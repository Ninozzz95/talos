package ai.talos;

import java.io.IOException;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.UnknownHostException;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import javax.net.SocketFactory;
import okhttp3.Dns;
import okhttp3.OkHttpClient;

/**
 * ⛔ 0.1.56 (11/12/2026): the resolver a model download CONNECTS with, so the address dialed is the address checked.
 *
 * Until now {@link TalosTransferRedirectPolicy} checked a Location's name, then {@code HttpURLConnection} resolved the same
 * name again to connect, with no check: a name that answers public to the first lookup and private to the second (DNS
 * rebinding) aimed the download, with its Range header, at a machine on the phone's own network. OkHttp asks this resolver
 * at connect time and dials exactly the list it returns, while Host, SNI and the certificate check stay on the URL's name.
 * The rules are {@link TalosTransferRedirectPolicy#connectAddresses}, one set for the redirect and for the connection.
 * Hermes does the same ({@code utils/url_safety.py} {@code _resolved_http_connect_ips}: re-resolve and validate at TCP
 * connect, dial the validated IP, keep Host/SNI on the hostname).
 *
 * A refusal is kept ({@link #refusal()}): OkHttp only lets a resolver throw {@link UnknownHostException}, which the runner
 * would retry as a network fault; the runner and the session read the code here and end the download with it instead.
 *
 * OkHttp asks a resolver only about NAMES: a URL written with an address ({@code https://10.0.0.1/}, {@code [::1]}) is
 * dialed straight away. {@link #client} therefore checks such a host with this same {@link #lookup} before the call (the
 * literal path of {@link TalosTransferRedirectPolicy#connectAddresses}, no lookup), so the one rule set covers both.
 */
final class TalosTransferDns implements Dns {

    private final TalosTransferRedirectPolicy.Resolver resolver;
    private final AtomicReference<String> refusal = new AtomicReference<>();

    TalosTransferDns(TalosTransferRedirectPolicy.Resolver resolver) {
        this.resolver = resolver;
    }

    @Override
    public List<InetAddress> lookup(String hostname) throws UnknownHostException {
        try {
            return TalosTransferRedirectPolicy.connectAddresses(hostname, resolver);
        } catch (TalosTransferRedirectPolicy.Refused refused) {
            refusal.compareAndSet(null, refused.getMessage());
            throw new UnknownHostException(refused.getMessage());
        } catch (UnknownHostException fault) {
            throw fault;
        } catch (IOException other) {
            UnknownHostException fault = new UnknownHostException(other.getMessage());
            fault.initCause(other);
            throw fault;
        }
    }

    /** The first {@code TALOS_WEB_*} code a connection was refused with, or null. Final for the download. */
    String refusal() {
        return refusal.get();
    }

    /**
     * The HTTP client of a model download. {@code sockets} is the Network's own factory on the phone (so the bytes stay on
     * the connection the job was granted), null for the default. No proxy, as the page reader
     * ({@link TalosSafeWebClient#productionHttpClient}): through a proxy the target's name is resolved by the proxy, and the
     * check above would see only the proxy's name. Redirects are followed by hand (the session's HEAD walk, the runner's
     * expired signature), never by OkHttp. {@code Accept-Encoding: identity} is set per request, which also keeps OkHttp's
     * transparent gzip off. An address-literal host is checked by the interceptor below (see the class comment).
     */
    static OkHttpClient client(SocketFactory sockets, TalosTransferDns dns, long connectMs, long readMs) {
        OkHttpClient.Builder builder = new OkHttpClient.Builder()
                .dns(dns)
                .proxy(Proxy.NO_PROXY)
                .followRedirects(false)
                .followSslRedirects(false)
                .connectTimeout(connectMs, TimeUnit.MILLISECONDS)
                .readTimeout(readMs, TimeUnit.MILLISECONDS);
        builder.addInterceptor(chain -> {
            String host = chain.request().url().host();
            if (TalosTransferRedirectPolicy.looksLikeLiteral(host)) dns.lookup(host);
            return chain.proceed(chain.request());
        });
        if (sockets != null) builder.socketFactory(sockets);
        return builder.build();
    }
}
