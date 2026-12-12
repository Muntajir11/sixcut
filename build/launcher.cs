// Sixcut.exe: starts the engine without a console window and opens Sixcut in its own app window.
// If Sixcut is already running, it only opens the window.
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using Microsoft.Win32;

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
        OpenWindow("http://localhost:" + Port);
    }

    // The person's default browser, when it is one that can show a page as a plain app window.
    static string DefaultBrowser()
    {
        try
        {
            // Newer Windows 11 keeps the choice under UserChoiceLatest; the older key can still name Edge.
            const string https = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\";
            string id = Registry.GetValue(https + @"UserChoiceLatest\ProgId", "ProgId", null) as string
                ?? Registry.GetValue(https + "UserChoice", "ProgId", null) as string;
            if (id == null) return null;
            string cmd = Registry.GetValue(@"HKEY_CLASSES_ROOT\" + id + @"\shell\open\command", null, null) as string;
            if (cmd == null) return null;
            string exe = cmd.StartsWith("\"") ? cmd.Substring(1, cmd.IndexOf('"', 1) - 1) : cmd.Split(' ')[0];
            string name = Path.GetFileName(exe).ToLowerInvariant();
            bool appWindow = name == "brave.exe" || name == "chrome.exe" || name == "msedge.exe" || name == "vivaldi.exe";
            return appWindow && File.Exists(exe) ? exe : null;
        }
        catch (Exception) { return null; }
    }

    // A Chromium browser can show a page as a plain app window: no tabs, no address bar. The person's
    // own default browser is used when it can; otherwise Edge, which ships with Windows. It runs in the
    // person's normal profile, as an installed web app does. A profile of its own made the browser show
    // its first-run screen, which asks which browser to import data from.
    static void OpenWindow(string url)
    {
        string chosen = DefaultBrowser();
        if (chosen != null) { Process.Start(chosen, "--app=" + url + " --window-size=1360,880"); return; }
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
            Process.Start(exe, "--app=" + url + " --window-size=1360,880");
            return;
        }
        Process.Start(url); // no Edge or Chrome: fall back to the default browser
    }
}
