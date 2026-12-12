// Sixcut.exe: starts the engine without a console window and opens the app in the browser.
// If Sixcut is already running, it only opens the browser.
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;

static class Launcher
{
    const int Port = 4780;

    [STAThread]
    static void Main()
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        try
        {
            using (var probe = new TcpClient()) { probe.Connect("127.0.0.1", Port); }
            Process.Start("http://localhost:" + Port);
            return;
        }
        catch (SocketException) { /* not running yet */ }

        var engine = new ProcessStartInfo(Path.Combine(dir, "sixcut-engine.exe"), "server.mjs")
        {
            WorkingDirectory = dir,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        // The program folder is read-only for some users, so the library lives in the user's profile.
        engine.EnvironmentVariables["SIXCUT_DATA"] =
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Sixcut");
        engine.EnvironmentVariables["FFMPEG_PATH"] = Path.Combine(dir, "ffmpeg.exe");
        engine.EnvironmentVariables["FFPROBE_PATH"] = Path.Combine(dir, "ffprobe.exe");
        Process.Start(engine);
    }
}
