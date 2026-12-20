// Call sound over USB, no audio cables. Runs as the adb shell user through app_process; nothing is installed.
//   probe  : says whether this phone lets us reach call audio (no call needed)
//   stream : during a call, stdout = what the other person says, stdin = what they hear
//            (both 16 kHz mono 16-bit little endian). Messages go to stderr. Ends when stdin closes.
import android.content.Context;
import android.content.ContextWrapper;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.os.Looper;
import java.io.FileDescriptor;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;

public final class CallAudio {
    static final int RATE = 16000;

    // The shell user's own package name, so the audio service accepts us.
    static final class Shell extends ContextWrapper {
        Shell(Context base) { super(base); }
        @Override public String getPackageName() { return "com.android.shell"; }
        @Override public String getOpPackageName() { return "com.android.shell"; }
        @Override public Context getApplicationContext() { return this; }
        @Override public android.content.AttributionSource getAttributionSource() {
            return new android.content.AttributionSource.Builder(2000).setPackageName("com.android.shell").build();
        }
    }

    static AudioManager audioManager() throws Exception {
        Class<?> thread = Class.forName("android.app.ActivityThread");
        Constructor<?> make = thread.getDeclaredConstructor();
        make.setAccessible(true);
        Object current = make.newInstance();
        Field slot = thread.getDeclaredField("sCurrentActivityThread");
        slot.setAccessible(true);
        slot.set(null, current);
        Context system = (Context) thread.getDeclaredMethod("getSystemContext").invoke(current);
        // Parts of the audio code ask "which app is this?", so give the process an app identity (as scrcpy does).
        Class<?> bindData = Class.forName("android.app.ActivityThread$AppBindData");
        Constructor<?> makeBind = bindData.getDeclaredConstructor();
        makeBind.setAccessible(true);
        Object bind = makeBind.newInstance();
        android.content.pm.ApplicationInfo info = new android.content.pm.ApplicationInfo();
        info.packageName = "com.android.shell";
        Field appInfo = bindData.getDeclaredField("appInfo");
        appInfo.setAccessible(true);
        appInfo.set(bind, info);
        Field bound = thread.getDeclaredField("mBoundApplication");
        bound.setAccessible(true);
        bound.set(current, bind);
        android.app.Application app = android.app.Instrumentation.newApplication(android.app.Application.class, new Shell(system));
        Field initial = thread.getDeclaredField("mInitialApplication");
        initial.setAccessible(true);
        initial.set(current, app);
        Constructor<AudioManager> audio = AudioManager.class.getDeclaredConstructor(Context.class);
        audio.setAccessible(true);
        return audio.newInstance(new Shell(system));
    }

    static Object call(AudioManager audio, String name, AudioFormat format) throws Exception {
        return AudioManager.class.getMethod(name, AudioFormat.class).invoke(audio, format);
    }

    public static void main(String[] args) {
        int status = 0;
        try {
            Looper.prepareMainLooper();
            AudioManager audio = audioManager();
            boolean ok = (Boolean) AudioManager.class.getMethod("isPstnCallAudioInterceptable").invoke(audio);
            if (args.length > 0 && args[0].equals("stream")) {
                if (!ok) throw new IllegalStateException("this phone does not give call audio");
                stream(audio);
            } else {
                System.out.println("call audio reachable: " + ok);
            }
        } catch (Throwable error) {
            Throwable cause = error.getCause() != null ? error.getCause() : error;
            System.err.println("FAILED: " + cause);
            status = 1;
        }
        System.exit(status);
    }

    static void stream(AudioManager audio) throws Exception {
        AudioFormat out = new AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build();
        AudioFormat in = new AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build();
        AudioTrack track = (AudioTrack) call(audio, "getCallUplinkInjectionAudioTrack", out);
        final AudioRecord record = (AudioRecord) call(audio, "getCallDownlinkExtractionAudioRecord", in);
        final FileOutputStream heard = new FileOutputStream(FileDescriptor.out);
        // The phone mic is left alone: muting it is untested and could stay on for later calls.
        System.err.println("ready");
        track.play();
        record.startRecording();
        Thread listen = new Thread(() -> {
            byte[] frame = new byte[640];
            try {
                while (true) {
                    int n = record.read(frame, 0, frame.length);
                    if (n < 0) break;
                    heard.write(frame, 0, n);
                }
            } catch (Exception ignored) {
            }
            System.exit(0);
        });
        listen.setDaemon(true);
        listen.start();
        FileInputStream speak = new FileInputStream(FileDescriptor.in);
        byte[] frame = new byte[640];
        int held = 0;
        int n;
        while ((n = speak.read(frame, held, frame.length - held)) > 0) {
            held += n;
            if (held < frame.length) continue;
            if (track.write(frame, 0, held) < 0) break;
            held = 0;
        }
    }
}
