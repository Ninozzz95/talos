package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import java.net.InetAddress;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/**
 * ⛔ 0.1.56 (11/12/2026): the address a model download CONNECTS to is the address that was checked.
 *
 * {@link TalosTransferRedirectPolicy} checked the Location's name once, then {@code HttpURLConnection} resolved it again on
 * its own to connect: a name that answers public to the check and private to the connection (DNS rebinding) reached the
 * phone's own network. Now the connection asks {@link TalosTransferDns}, which resolves, checks EVERY answer and hands the
 * connector exactly those answers (Hermes, {@code utils/url_safety.py} {@code _resolved_http_connect_ips}).
 *
 * No network: names are answered by a fake that can change its answer between two lookups, as a rebinding server does.
 */
public class TalosTransferDnsTest {

    /** Answers each name from a queue: the next lookup of the same name may get a different answer. */
    private static final class RebindingDns implements TalosTransferRedirectPolicy.Resolver {
        final Map<String, Deque<String[]>> answers = new HashMap<>();
        final List<String> asked = new ArrayList<>();

        RebindingDns then(String host, String... addresses) {
            answers.computeIfAbsent(host, ignored -> new ArrayDeque<>()).add(addresses);
            return this;
        }

        @Override
        public InetAddress[] resolve(String host) throws UnknownHostException {
            asked.add(host);
            Deque<String[]> queue = answers.get(host);
            if (queue == null || queue.isEmpty()) throw new UnknownHostException(host);
            String[] found = queue.size() > 1 ? queue.poll() : queue.peek();
            InetAddress[] out = new InetAddress[found.length];
            for (int i = 0; i < found.length; i++) out[i] = InetAddress.getByName(found[i]);
            return out;
        }
    }

    private static final URL HUB = url("https://huggingface.co/org/model/resolve/main/model.gguf");
    private static final String CDN = "https://cas-bridge.xethub.hf.co/xet-bridge-us/abc?Expires=1999999999";

    private static URL url(String text) {
        try {
            return new URL(text);
        } catch (IOException invalid) {
            throw new AssertionError(invalid);
        }
    }

    private static List<InetAddress> addresses(String... text) throws UnknownHostException {
        List<InetAddress> out = new ArrayList<>();
        for (String one : text) out.add(InetAddress.getByName(one));
        return out;
    }

    private static void assertRefusedAtConnect(TalosTransferDns dns, String host, String code) {
        try {
            List<InetAddress> went = dns.lookup(host);
            fail(host + " must be refused at connect with " + code + ", the connector got " + went);
        } catch (UnknownHostException refused) {
            assertEquals(host, code, refused.getMessage());
        }
        assertEquals(host, code, dns.refusal());
    }

    @Test
    public void theConnectorGetsExactlyTheCheckedAnswers() throws Exception {
        RebindingDns resolver = new RebindingDns().then("cas-bridge.xethub.hf.co", "18.239.83.12", "2600:9000:2000::1");
        TalosTransferDns dns = new TalosTransferDns(resolver);

        assertEquals(addresses("18.239.83.12", "2600:9000:2000::1"), dns.lookup("cas-bridge.xethub.hf.co"));
        assertNull(dns.refusal());
    }

    @Test
    public void oneLookupPerConnectionAndItIsTheOneDialed() throws Exception {
        // A second lookup would get the inside answer: the connector must get the answer that was checked.
        RebindingDns resolver = new RebindingDns()
                .then("cdn.example.com", "18.239.83.12")
                .then("cdn.example.com", "10.0.0.1");
        TalosTransferDns dns = new TalosTransferDns(resolver);

        assertEquals(addresses("18.239.83.12"), dns.lookup("cdn.example.com"));
        assertEquals(Arrays.asList("cdn.example.com"), resolver.asked);
    }

    @Test
    public void aNameCheckedPublicThatRebindsToTheHomeNetworkIsRefusedAtConnect() throws Exception {
        // First answer for the redirect check, second for the connection: the attack in one name.
        RebindingDns resolver = new RebindingDns()
                .then("huggingface.co", "18.244.202.68")
                .then("cas-bridge.xethub.hf.co", "18.239.83.12")
                .then("cas-bridge.xethub.hf.co", "192.168.1.1");

        URL checked = TalosTransferRedirectPolicy.next(HUB, CDN, 0, resolver);
        assertEquals("cas-bridge.xethub.hf.co", checked.getHost());

        TalosTransferDns dns = new TalosTransferDns(resolver);
        assertRefusedAtConnect(dns, checked.getHost(), "TALOS_WEB_URL_BLOCKED:address");
        assertEquals(Arrays.asList("cas-bridge.xethub.hf.co", "cas-bridge.xethub.hf.co"), resolver.asked);
    }

    @Test
    public void everyRebindingTargetIsRefusedNotOnlyLoopback() throws Exception {
        for (String inside : new String[] {
                "127.0.0.1", "10.0.0.8", "172.16.4.4", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
                "::1", "fd00::1", "fe80::1", "::ffff:192.168.1.1"}) {
            RebindingDns resolver = new RebindingDns().then("cdn.example.com", inside);
            assertRefusedAtConnect(new TalosTransferDns(resolver), "cdn.example.com", "TALOS_WEB_URL_BLOCKED:address");
        }
    }

    @Test
    public void oneInsideAnswerAmongPublicOnesRefusesTheWholeSet() throws Exception {
        RebindingDns resolver = new RebindingDns().then("cdn.example.com", "18.239.83.12", "10.1.2.3", "18.239.83.13");
        assertRefusedAtConnect(new TalosTransferDns(resolver), "cdn.example.com", "TALOS_WEB_URL_BLOCKED:address");
    }

    @Test
    public void localNamesAreRefusedWithoutAnyLookup() throws Exception {
        for (String local : new String[] {"localhost", "router", "nas.local", "printer.lan", "box.home.arpa", "x.internal"}) {
            RebindingDns resolver = new RebindingDns().then(local, "18.239.83.12");
            assertRefusedAtConnect(new TalosTransferDns(resolver), local, "TALOS_WEB_URL_BLOCKED:hostname");
            assertTrue(local + " must not be looked up", resolver.asked.isEmpty());
        }
    }

    @Test
    public void theNameIsCheckedAsTheConnectorWillUseIt() throws Exception {
        RebindingDns resolver = new RebindingDns().then("cdn.example.com", "18.239.83.12");
        TalosTransferDns dns = new TalosTransferDns(resolver);

        assertEquals(addresses("18.239.83.12"), dns.lookup("CDN.Example.com."));
        assertEquals(Arrays.asList("cdn.example.com"), resolver.asked);
    }

    @Test
    public void literalAddressesAreCheckedWithoutAnyLookup() throws Exception {
        RebindingDns resolver = new RebindingDns();
        TalosTransferDns dns = new TalosTransferDns(resolver);

        assertEquals(addresses("18.239.83.12"), dns.lookup("18.239.83.12"));
        assertRefusedAtConnect(new TalosTransferDns(resolver), "192.168.1.1", "TALOS_WEB_URL_BLOCKED:address");
        assertRefusedAtConnect(new TalosTransferDns(resolver), "999.1.1.1", "TALOS_WEB_URL_BLOCKED:address");
        assertTrue(resolver.asked.isEmpty());
    }

    @Test
    public void aNameThatDoesNotResolveIsANetworkFaultNotARefusal() throws Exception {
        TalosTransferDns missing = new TalosTransferDns(new RebindingDns());
        try {
            missing.lookup("cdn.example.com");
            fail("an unknown name must fail");
        } catch (UnknownHostException fault) {
            assertEquals("cdn.example.com", fault.getMessage());
        }
        assertNull("a network fault is retried, never final", missing.refusal());

        TalosTransferDns empty = new TalosTransferDns(host -> new InetAddress[0]);
        try {
            empty.lookup("cdn.example.com");
            fail("an empty answer must fail");
        } catch (UnknownHostException fault) {
            assertEquals("TALOS_WEB_ADDRESS_NOT_FOUND", fault.getMessage());
        }
        assertNull(empty.refusal());
    }

    @Test
    public void theFirstRefusalIsKept() throws Exception {
        RebindingDns resolver = new RebindingDns().then("cdn.example.com", "10.0.0.1").then("localhost", "18.239.83.12");
        TalosTransferDns dns = new TalosTransferDns(resolver);
        assertRefusedAtConnect(dns, "cdn.example.com", "TALOS_WEB_URL_BLOCKED:address");
        try {
            dns.lookup("localhost");
            fail("localhost must be refused");
        } catch (UnknownHostException refused) {
            assertEquals("TALOS_WEB_URL_BLOCKED:hostname", refused.getMessage());
        }
        assertEquals("TALOS_WEB_URL_BLOCKED:address", dns.refusal());
    }

    /** Counts the sockets the client opens: a refused address must not get one. */
    private static final class CountingSockets extends javax.net.SocketFactory {
        int made;

        @Override
        public java.net.Socket createSocket() {
            made++;
            return new java.net.Socket();
        }

        @Override
        public java.net.Socket createSocket(String host, int port) throws IOException {
            throw new IOException("unused");
        }

        @Override
        public java.net.Socket createSocket(String host, int port, InetAddress local, int localPort) throws IOException {
            throw new IOException("unused");
        }

        @Override
        public java.net.Socket createSocket(InetAddress host, int port) throws IOException {
            throw new IOException("unused");
        }

        @Override
        public java.net.Socket createSocket(InetAddress host, int port, InetAddress local, int localPort)
                throws IOException {
            throw new IOException("unused");
        }
    }

    /**
     * OkHttp never asks a resolver about a host written as an address: through the real client such a URL used to be
     * dialed with no check at all. Now the client sends it through the same rules, before any socket.
     */
    @Test
    public void anAddressWrittenInTheUrlIsCheckedByTheRealClientBeforeAnySocket() throws Exception {
        for (String target : new String[] {"http://10.0.0.1:9/model.gguf", "https://127.0.0.1:4391/model.gguf",
                "http://[::1]:9/model.gguf", "https://169.254.169.254/latest/meta-data/"}) {
            RebindingDns resolver = new RebindingDns();
            TalosTransferDns dns = new TalosTransferDns(resolver);
            CountingSockets sockets = new CountingSockets();
            okhttp3.OkHttpClient client = TalosTransferDns.client(sockets, dns, 2_000, 2_000);
            okhttp3.Request request = new okhttp3.Request.Builder().url(target).head().build();
            try (okhttp3.Response went = client.newCall(request).execute()) {
                fail(target + " must be refused, it answered " + went.code());
            } catch (UnknownHostException refused) {
                assertEquals(target, "TALOS_WEB_URL_BLOCKED:address", refused.getMessage());
            }
            assertEquals(target, "TALOS_WEB_URL_BLOCKED:address", dns.refusal());
            assertEquals(target + " must not get a socket", 0, sockets.made);
            assertTrue(target + " is checked without a lookup", resolver.asked.isEmpty());
        }
    }

    /**
     * The hook: both places that open a model download connection go through the guarded client, none through the
     * platform's own resolution. Source read on purpose (the runner needs a device to run).
     */
    @Test
    public void bothDownloadConnectionsUseTheGuardedResolver() throws Exception {
        for (String path : new String[] {
                "src/main/java/ai/talos/TalosTransferRunner.java",
                "src/main/java/ai/talos/TalosTransferSession.java"}) {
            String source = new String(Files.readAllBytes(new File(path).toPath()), StandardCharsets.UTF_8);
            assertFalse(path + " must not open a connection that resolves the name again",
                    source.contains("openConnection("));
            assertTrue(path + " must connect through TalosTransferDns", source.contains("new TalosTransferDns("));
            assertTrue(path + " must build the guarded client", source.contains("TalosTransferDns.client("));
            assertTrue(path + " must end the download on a refusal, not retry it", source.contains("dns.refusal()"));
        }
        String dns = new String(Files.readAllBytes(
                new File("src/main/java/ai/talos/TalosTransferDns.java").toPath()), StandardCharsets.UTF_8);
        for (String must : new String[] {".dns(dns)", ".proxy(Proxy.NO_PROXY)", ".followRedirects(false)",
                ".followSslRedirects(false)", "looksLikeLiteral(host)) dns.lookup(host)"}) {
            assertTrue("the guarded client must set " + must, dns.contains(must));
        }
    }
}
