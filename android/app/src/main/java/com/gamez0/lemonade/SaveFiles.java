package com.gamez0.lemonade;

import android.content.Context;
import android.util.AtomicFile;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Atomic saves on the WebView bridge thread, before the page reports success. */
public final class SaveFiles {
    private final File directory;

    SaveFiles(Context context) {
        directory = new File(context.getFilesDir(), "game-saves");
    }

    private AtomicFile file(String key) {
        switch (key) {
            case "lemonade-tycoon.reboot.save":
                return new AtomicFile(new File(directory, "current.json"));
            case "lemonade-tycoon.reboot.backup":
                return new AtomicFile(new File(directory, "previous.json"));
            case "lemonade-tycoon.reboot.companies":
                return new AtomicFile(new File(directory, "companies.json"));
            default:
                throw new IllegalArgumentException("Unknown save key");
        }
    }

    @JavascriptInterface
    public synchronized String getItem(String key) {
        AtomicFile file = file(key);
        try {
            return new String(file.readFully(), StandardCharsets.UTF_8);
        } catch (FileNotFoundException missing) {
            if (!file.getBaseFile().exists()) return null;
            throw new IllegalStateException("Save could not be read", missing);
        } catch (IOException error) {
            throw new IllegalStateException("Save could not be read", error);
        }
    }

    @JavascriptInterface
    public synchronized void setItem(String key, String raw) {
        byte[] bytes = raw.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > BuildConfig.MAX_SAVE_BYTES) {
            throw new IllegalArgumentException("Save is too large");
        }

        AtomicFile file = file(key);
        FileOutputStream stream = null;
        try {
            stream = file.startWrite();
            stream.write(bytes);
            stream.getFD().sync();
            file.finishWrite(stream);
        } catch (IOException error) {
            if (stream != null) file.failWrite(stream);
            throw new IllegalStateException("Save could not be written", error);
        }
    }
}
