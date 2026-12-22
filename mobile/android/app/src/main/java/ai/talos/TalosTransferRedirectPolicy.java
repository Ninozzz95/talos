package ai.talos;

import java.io.IOException;
import java.net.InetAddress;
import java.net.MalformedURLException;
import java.net.URL;
import java.net.UnknownHostException;

/**
 * ⛔ 0.1.56 (11/12/2026): where a model download may be sent by a redirect.
 *
 * {@link TalosTransferSession} asks the Hub with HEAD and follows the Location by hand, because the Hub answers first with a
 * relative hop and then with the signed CDN address. Until now any Location was taken: an http one, a private address, a
 * name that resolves to the home network. The runner then downloads from that address with the Range header, so a Hub
 * answer (or anything that can forge it) could aim the phone at a machine on its own network.
 *
 * The rules and the codes are the page reader's ({@link TalosSafeWebClient#walk} and {@code validate}), so the phone has
 * one vocabulary: https only ({@code TALOS_WEB_REDIRECT_DOWNGRADE} from https to http, {@code TALOS_WEB_URL_BLOCKED:scheme}
 * for anything else), no credentials, no local names, only public addresses ({@link TalosPublicAddressPolicy}, the same
 * IANA list), at most {@link #MAX_REDIRECTS} redirects. A name is resolved through the {@link Resolver} it is given (the
 * download's own Network on the phone, a fake in the JVM tests) and EVERY answer must be public.
 *
 * Pure Java on purpose: no Android type, so the JVM tests run it without a device.
 *
 * ⛔ 0.1.56, DNS rebinding: checking the name here is not enough on its own, because the connection used to resolve it
 * again. {@link #connectAddresses} is now also the connection's resolver ({@link TalosTransferDns}).
 */
final class TalosTransferRedirectPolicy {

    /** The same ceiling as the page reader ({@link TalosSafeWebClient#MAX_REDIRECTS}). */
    static final int MAX_REDIRECTS = 5;

    /** Who turns a host name into addresses. On the phone: the download's Network, or the system. */
    interface Resolver {
        InetAddress[] resolve(String host) throws UnknownHostException;
    }

    static final Resolver SYSTEM = InetAddress::getAllByName;

    /**
     * A redirect that must not be followed. Final, not a network fault: the session ends the download with this code
     * rather than letting the runner retry it as if the network had failed.
     */
    static final class Refused extends IOException {
        Refused(String code) {
            super(code);
        }
    }

    private TalosTransferRedirectPolicy() {}

    /**
     * The address the redirect points at, checked. {@code redirects} is how many have already been followed.
     *
     * @throws Refused with a {@code TALOS_WEB_*} code when the hop must not happen
     * @throws UnknownHostException when the name does not resolve (a network fault: the runner may retry)
     */
    static URL next(URL current, String location, int redirects, Resolver resolver) throws IOException {
        if (redirects >= MAX_REDIRECTS) throw new Refused("TALOS_WEB_TOO_MANY_REDIRECTS");
        if (location == null || location.trim().isEmpty()) throw new Refused("TALOS_WEB_REDIRECT_INVALID");

        final URL target;
        try {
            target = new URL(current, location.trim());
        } catch (MalformedURLException invalid) {
            throw blocked("invalid");
        }

        String scheme = target.getProtocol().toLowerCase(java.util.Locale.ROOT);
        if ("http".equals(scheme) && "https".equalsIgnoreCase(current.getProtocol())) {
            throw new Refused("TALOS_WEB_REDIRECT_DOWNGRADE");
        }
        if (!"https".equals(scheme)) throw blocked("scheme");
        if (target.getUserInfo() != null) throw blocked("credentials");

        connectAddresses(target.getHost(), resolver);
        return target;
    }

    /**
     * ⛔ 0.1.56: the addresses a connection to {@code rawHost} may use, every one checked. The redirect check above and the
     * connection itself ({@link TalosTransferDns}, OkHttp's resolver for the download) both come here, so a name is
     * checked on the SAME lookup the connector dials: a second answer (DNS rebinding) is never dialed unchecked.
     *
     * @return exactly the answers that were checked, in the resolver's order
     * @throws Refused {@code TALOS_WEB_URL_BLOCKED:hostname} for a local name, {@code :address} if any answer is not public
     * @throws UnknownHostException when the name does not resolve (a network fault: the runner may retry)
     */
    static java.util.List<InetAddress> connectAddresses(String rawHost, Resolver resolver) throws IOException {
        String host = normalized(rawHost);
        if (host.isEmpty()) throw blocked("invalid");
        if (isLocalName(host)) throw blocked("hostname");

        InetAddress[] addresses;
        if (looksLikeLiteral(host)) {
            addresses = new InetAddress[] { literal(host) };
        } else {
            addresses = resolver.resolve(host);
            if (addresses == null || addresses.length == 0) {
                throw new UnknownHostException("TALOS_WEB_ADDRESS_NOT_FOUND");
            }
        }
        for (InetAddress address : addresses) {
            if (address == null || !TalosPublicAddressPolicy.isPublic(address)) throw blocked("address");
        }
        return java.util.Collections.unmodifiableList(java.util.Arrays.asList(addresses.clone()));
    }

    /** The host as the connection will use it: no IPv6 brackets, no trailing dot, lower case. */
    private static String normalized(String raw) {
        String host = raw == null ? "" : raw.toLowerCase(java.util.Locale.ROOT);
        if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
        while (host.endsWith(".")) host = host.substring(0, host.length() - 1);
        return host;
    }

    /** The page reader's local names, plus a single label (no dot), as the JavaScript check does. */
    private static boolean isLocalName(String host) {
        return host.equals("localhost")
                || host.endsWith(".localhost")
                || host.endsWith(".local")
                || host.endsWith(".internal")
                || host.endsWith(".lan")
                || host.endsWith(".home.arpa")
                || (!host.contains(".") && !host.contains(":"));
    }

    /**
     * An address written as numbers. Package-private for {@link TalosTransferDns#client}: OkHttp never asks a {@code Dns}
     * about such a host, so the client sends it through {@link #connectAddresses} itself.
     */
    static boolean looksLikeLiteral(String host) {
        return host.contains(":") || host.matches("[0-9.]+");
    }

    /**
     * An address written as numbers, parsed WITHOUT any lookup: IPv4 only as four decimal octets (so {@code 999.1.1.1} or
     * {@code 1.2.3} never reach DNS), IPv6 through {@link InetAddress#getByName}, which never resolves a string with ':'.
     */
    private static InetAddress literal(String host) throws Refused {
        if (!host.contains(":")) {
            String[] parts = host.split("\\.", -1);
            if (parts.length != 4) throw blocked("address");
            byte[] bytes = new byte[4];
            for (int i = 0; i < 4; i++) {
                if (parts[i].isEmpty() || parts[i].length() > 3) throw blocked("address");
                int value = Integer.parseInt(parts[i]);
                if (value > 255) throw blocked("address");
                bytes[i] = (byte) value;
            }
            try {
                return InetAddress.getByAddress(bytes);
            } catch (UnknownHostException impossible) {
                throw blocked("address");
            }
        }
        try {
            return InetAddress.getByName(host);
        } catch (UnknownHostException invalid) {
            throw blocked("address");
        }
    }

    private static Refused blocked(String reason) {
        return new Refused("TALOS_WEB_URL_BLOCKED:" + reason);
    }
}
