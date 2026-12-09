package ai.talos;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** The model listing must not hand dictation files to the GGUF reader (logcat «invalid magic» x200). */
public class TalosLlamaGgufGateTest {

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private String write(String name, String head) throws IOException {
        File file = folder.newFile(name);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(head.getBytes(StandardCharsets.US_ASCII));
        }
        return file.getPath();
    }

    @Test
    public void dictationFilesAreNeverOpenedAsModels() throws IOException {
        assertFalse(TalosLlamaEngine.isConversational(write("tokens.txt", "<blk> 0\n")));
        assertFalse(TalosLlamaEngine.isConversational(write("encoder.int8.onnx", "\u0008\u0007ONNX")));
        assertFalse(TalosLlamaEngine.looksLikeGguf(write("disguised.onnx", "GGUF\u0003")));
    }

    @Test
    public void aGgufNameWithoutTheMagicIsNotAModel() throws IOException {
        assertFalse(TalosLlamaEngine.isConversational(write("broken.gguf", "GGML")));
        assertFalse(TalosLlamaEngine.isConversational(write("short.gguf", "GG")));
    }

    @Test
    public void aRealGgufHeaderStillGoesToTheReader() throws IOException {
        assertTrue(TalosLlamaEngine.looksLikeGguf(write("model-Q4_K_M.GGUF", "GGUF\u0003\u0000")));
        assertTrue(TalosLlamaEngine.isConversational(write("model.gguf", "GGUF\u0003\u0000")));
    }
}
