// Sixcut.exe: starts the engine without a console window and opens Sixcut in its own app window.
// If Sixcut is already running, it only opens the window.
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Threading;

static class Launcher
{
    const int Port = 4780;

    static bool Running()
    {
        try { using (var probe = new TcpClient()) { probe.Connect("127.0.0.1", Port); } return true; }
        catch (SocketException) { return false; }
    }

    [STAThread]
    static void Main()
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Sixcut");
        if (!Running())
        {
            var engine = new ProcessStartInfo(Path.Combine(dir, "sixcut-engine.exe"), "server.mjs")
            {
                WorkingDirectory = dir,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            // The program folder is read-only for some users, so the library lives in the user's profile.
            engine.EnvironmentVariables["SIXCUT_DATA"] = data;
            engine.EnvironmentVariables["FFMPEG_PATH"] = Path.Combine(dir, "ffmpeg.exe");
            engine.EnvironmentVariables["FFPROBE_PATH"] = Path.Combine(dir, "ffprobe.exe");
            engine.EnvironmentVariables["SIXCUT_NO_OPEN"] = "1"; // this launcher opens the window itself
            Process.Start(engine);
            for (int i = 0; i < 60 && !Running(); i++) Thread.Sleep(250);
        }
        OpenWindow("http://localhost:" + Port, Path.Combine(data, "window"));
    }

    // Edge ships with Windows and can show a page as a plain app window: no tabs, no address bar.
    // A profile folder of its own keeps that window separate from the user's everyday browsing.
    static void OpenWindow(string url, string profile)
    {
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string[] browsers =
        {
            Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
        };
        foreach (string exe in browsers)
        {
            if (!File.Exists(exe)) continue;
            Process.Start(exe, "--app=" + url + " --user-data-dir=\"" + profile + "\" --no-first-run --no-default-browser-check --window-size=1360,880");
            return;
        }
        Process.Start(url); // no Edge or Chrome: fall back to the default browser
    }
}
