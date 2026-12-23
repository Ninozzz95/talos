package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.net.InetAddress;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/**
 * ⛔ 0.1.56 (11/12/2026): the Location of a model download is checked like a page read. Before, {@code resolveOn} took any
 * Location to another host: http, a private address, a name that resolves to the home network.
 *
 * No network: names are resolved by a fake that answers from a table and records what it was asked; a literal address must
 * never reach it.
 */
public class TalosTransferRedirectPolicyTest {

    private static final class FakeDns implements TalosTransferRedirectPolicy.Resolver {
        final Map<String, String[]> answers = new HashMap<>();
        final List<String> asked = new ArrayList<>();

        FakeDns answer(String host, String... addresses) {
            answers.put(host, addresses);
            return this;
        }

        @Override
        public InetAddress[] resolve(String host) throws UnknownHostException {
            asked.add(host);
            String[] found = answers.get(host);
            if (found == null) throw new UnknownHostException(host);
            InetAddress[] out = new InetAddress[found.length];
            for (int i = 0; i < found.length; i++) out[i] = InetAddress.getByName(found[i]);
            return out;
        }
    }

    private static final URL HUB = url("https://huggingface.co/org/model/resolve/main/model.gguf");

    private static URL url(String text) {
        try {
            return new URL(text);
        } catch (IOException invalid) {
            throw new AssertionError(invalid);
        }
    }

    private static FakeDns publicDns() {
        return new FakeDns()
                .answer("huggingface.co", "18.244.202.68")
                .answer("cas-bridge.xethub.hf.co", "18.239.83.12", "2600:9000:2000::1");
    }

    private static void assertRefused(String code, String location, int redirects, FakeDns dns) throws IOException {
        try {
            URL went = TalosTransferRedirectPolicy.next(HUB, location, redirects, dns);
            fail(location + " must be refused with " + code + ", went to " + went);
        } catch (TalosTransferRedirectPolicy.Refused refused) {
            assertEquals(location, code, refused.getMessage());
        }
    }

    @Test
    public void followsTheHubRelativeHopAndThePublicHttpsCdn() throws Exception {
        FakeDns dns = publicDns();
        assertEquals(
                "https://huggingface.co/api/resolve-cache/models/org/model/abc/model.gguf",
                TalosTransferRedirectPolicy.next(HUB, "/api/resolve-cache/models/org/model/abc/model.gguf", 0, dns)
                        .toString());
        assertEquals(
                "https://cas-bridge.xethub.hf.co/xet-bridge-us/abc?X-Amz-Expires=3600",
                TalosTransferRedirectPolicy.next(
                        HUB, "https://cas-bridge.xethub.hf.co/xet-bridge-us/abc?X-Amz-Expires=3600", 1, dns)
                        .toString());
        assertEquals(List.of("huggingface.co", "cas-bridge.xethub.hf.co"), dns.asked);
    }

    @Test
    public void neverFromHttpsToHttp() throws Exception {
        assertRefused("TALOS_WEB_REDIRECT_DOWNGRADE", "http://cas-bridge.xethub.hf.co/abc", 0, publicDns());
    }

    @Test
    public void onlyHttps() throws Exception {
        URL plain = url("http://mirror.example.org/model.gguf");
        try {
            TalosTransferRedirectPolicy.next(plain, "/again", 0, publicDns().answer("mirror.example.org", "93.184.216.34"));
            fail("an http hop is never followed");
        } catch (TalosTransferRedirectPolicy.Refused refused) {
            assertEquals("TALOS_WEB_URL_BLOCKED:scheme", refused.getMessage());
        }
        assertRefused("TALOS_WEB_URL_BLOCKED:scheme", "file:///data/data/ai.talos/files/secret", 0, publicDns());
        assertRefused("TALOS_WEB_URL_BLOCKED:scheme", "ftp://cas-bridge.xethub.hf.co/abc", 0, publicDns());
    }

    @Test
    public void noCredentialsInTheLocation() throws Exception {
        assertRefused("TALOS_WEB_URL_BLOCKED:credentials", "https://user:pw@cas-bridge.xethub.hf.co/abc", 0, publicDns());
    }

    @Test
    public void noLocalNames() throws Exception {
        for (String location : new String[] {
                "https://localhost/x", "https://localhost./x", "https://api.localhost/x", "https://nas.local/x",
                "https://router.lan/x", "https://box.home.arpa/x", "https://metadata.internal/x", "https://intranet/x",
        }) {
            FakeDns dns = publicDns();
            assertRefused("TALOS_WEB_URL_BLOCKED:hostname", location, 0, dns);
            assertTrue(location + " must not be resolved", dns.asked.isEmpty());
        }
    }

    @Test
    public void literalAddressesAreCheckedWithoutAnyLookup() throws Exception {
        for (String location : new String[] {
                "https://127.0.0.1/x", "https://10.0.0.8/x", "https://192.168.1.20:8443/x", "https://169.254.169.254/latest",
                "https://100.64.0.1/x", "https://[::1]/x", "https://[fd00::5]/x", "https://[fe80::1]/x",
                "https://[::ffff:10.0.0.1]/x", "https://999.1.1.1/x", "https://8.8.8.256/x", "https://1.2.3/x", "https://0.0.0.0/x",
        }) {
            FakeDns dns = publicDns();
            assertRefused("TALOS_WEB_URL_BLOCKED:address", location, 0, dns);
            assertTrue(location + " must not be resolved", dns.asked.isEmpty());
        }
        FakeDns dns = publicDns();
        assertEquals("https://93.184.216.34/x", TalosTransferRedirectPolicy.next(HUB, "https://93.184.216.34/x", 0, dns).toString());
        assertEquals("https://[2606:4700:4700::1111]/x",
                TalosTransferRedirectPolicy.next(HUB, "https://[2606:4700:4700::1111]/x", 0, dns).toString());
        assertTrue(dns.asked.isEmpty());
    }

    @Test
    public void aNameThatResolvesToThePhonesOwnNetworkIsRefused() throws Exception {
        FakeDns dns = publicDns()
                .answer("cdn.evil.example", "192.168.1.1")
                .answer("mixed.evil.example", "93.184.216.34", "10.0.0.5")
                .answer("v6.evil.example", "fd12::1")
                .answer("nip.evil.example", "127.0.0.1");
        for (String host : new String[] { "cdn.evil.example", "mixed.evil.example", "v6.evil.example", "nip.evil.example" }) {
            assertRefused("TALOS_WEB_URL_BLOCKED:address", "https://" + host + "/model.gguf", 0, dns);
        }
        assertTrue(dns.asked.contains("mixed.evil.example"));
    }

    @Test
    public void theNameIsResolvedAsTheConnectionWillUseIt() throws Exception {
        FakeDns dns = publicDns();
        TalosTransferRedirectPolicy.next(HUB, "https://CAS-Bridge.XetHub.hf.co./abc", 0, dns);
        assertEquals(List.of("cas-bridge.xethub.hf.co"), dns.asked);
    }

    @Test
    public void aNameThatDoesNotResolveIsANetworkFaultNotARefusal() throws Exception {
        try {
            TalosTransferRedirectPolicy.next(HUB, "https://unknown.example.org/x", 0, publicDns());
            fail("an unresolved name cannot be followed");
        } catch (TalosTransferRedirectPolicy.Refused refused) {
            fail("a DNS failure is retried by the runner, not a final refusal");
        } catch (UnknownHostException expected) {
            assertEquals("unknown.example.org", expected.getMessage());
        }
        FakeDns empty = publicDns().answer("empty.example.org");
        try {
            TalosTransferRedirectPolicy.next(HUB, "https://empty.example.org/x", 0, empty);
            fail("an empty answer cannot be followed");
        } catch (TalosTransferRedirectPolicy.Refused refused) {
            fail("an empty answer is a network fault");
        } catch (UnknownHostException expected) {
            assertEquals("TALOS_WEB_ADDRESS_NOT_FOUND", expected.getMessage());
        }
    }

    @Test
    public void atMostFiveRedirects() throws Exception {
        FakeDns dns = publicDns();
        TalosTransferRedirectPolicy.next(HUB, "/hop", TalosTransferRedirectPolicy.MAX_REDIRECTS - 1, dns);
        assertRefused("TALOS_WEB_TOO_MANY_REDIRECTS", "/hop", TalosTransferRedirectPolicy.MAX_REDIRECTS, dns);
        assertEquals(5, TalosTransferRedirectPolicy.MAX_REDIRECTS);
    }

    @Test
    public void anEmptyLocationIsInvalid() throws Exception {
        assertRefused("TALOS_WEB_REDIRECT_INVALID", "  ", 0, publicDns());
    }

    @Test
    public void aRefusalIsAnIoExceptionWithTheCodeAsItsMessage() {
        IOException refused = new TalosTransferRedirectPolicy.Refused("TALOS_WEB_URL_BLOCKED:address");
        assertEquals("TALOS_WEB_URL_BLOCKED:address", refused.getMessage());
    }
}
