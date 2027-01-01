package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class TalosTemaAvvioTest {
    @Test
    public void followsTheThemeForcedInTheApp() {
        assertEquals(Boolean.TRUE, TalosTemaAvvio.scuro("{\"theme\":\"calm\",\"mode\":\"dark\",\"calm_migrated\":true}"));
        assertEquals(Boolean.FALSE, TalosTemaAvvio.scuro("{\"theme\":\"calm\",\"mode\":\"light\",\"calm_migrated\":true}"));
    }

    @Test
    public void leavesTheDeviceThemeWhenTheAppFollowsIt() {
        assertNull(TalosTemaAvvio.scuro("{\"theme\":\"calm\",\"mode\":\"system\"}"));
    }

    @Test
    public void leavesTheDeviceThemeWhenNothingReadableIsSaved() {
        assertNull(TalosTemaAvvio.scuro(null));
        assertNull(TalosTemaAvvio.scuro(""));
        assertNull(TalosTemaAvvio.scuro("dark"));
        assertNull(TalosTemaAvvio.scuro("{\"theme\":\"calm\"}"));
        assertNull(TalosTemaAvvio.scuro("{\"mode\":null}"));
    }
}
