// Sixcut.exe: starts the engine without a console window, opens Sixcut in its own app window, and
// stays in the notification area so scheduled posts keep going out after the window is closed.
// A second start only opens the window. "--background" (used by "Start with Windows") opens none.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Launcher
{
    const int Port = 4780;
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static readonly string Url = "http://localhost:" + Port;
    static readonly string Local = "http://127.0.0.1:" + Port; // for the launcher's own requests: no name lookup, so a stopped engine is noticed at once
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Sixcut");
    static NotifyIcon tray;
    static int lastNotice;
    static int misses;
    static bool primed; // the first answer only records where the list stands, so old news is not shown again

    static bool PortOpen()
    {
        try { using (var probe = new TcpClient()) { probe.Connect("127.0.0.1", Port); } return true; }
        catch (SocketException) { return false; }
    }

    // The engine writes a new key to this file at every start. Only this Windows user can read it,
    // and only someone holding it may use the app.
    static string Key()
    {
        try { return File.ReadAllText(Path.Combine(Data, "session")).Trim(); } catch (Exception) { return ""; }
    }
    static string WindowUrl() { return Url + "/?k=" + Key(); }

    /// One request to the engine. Status 0 means nothing is listening; -1 means it did not answer in time.
    static string Http(string method, string path, out int status)
    {
        var req = (HttpWebRequest)WebRequest.Create(Local + path);
        req.Method = method;
        req.Timeout = 3000;
        req.Proxy = null;
        req.Headers["X-Sixcut-Key"] = Key();
        if (method == "POST") req.ContentLength = 0;
        try
        {
            using (var res = (HttpWebResponse)req.GetResponse())
            using (var reader = new StreamReader(res.GetResponseStream()))
            {
                status = (int)res.StatusCode;
                return reader.ReadToEnd();
            }
        }
        catch (WebException e)
        {
            var res = e.Response as HttpWebResponse;
            status = res != null ? (int)res.StatusCode : e.Status == WebExceptionStatus.Timeout ? -1 : 0;
            return null;
        }
    }

    // Something else may be using the port, so the answer has to come from Sixcut itself.
    static bool IsSixcut()
    {
        int status;
        string body = Http("GET", "/api/ping", out status);
        return status == 200 && body != null && body.Contains("sixcut");
    }

    static void StartEngine(string dir)
    {
        Directory.CreateDirectory(Data);
        var engine = new ProcessStartInfo(Path.Combine(dir, "sixcut-engine.exe"), "server.mjs")
        {
            WorkingDirectory = dir,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        // The program folder is read-only for some users, so the library lives in the user's profile.
        engine.EnvironmentVariables["SIXCUT_DATA"] = Data;
        engine.EnvironmentVariables["FFMPEG_PATH"] = Path.Combine(dir, "ffmpeg.exe");
        engine.EnvironmentVariables["FFPROBE_PATH"] = Path.Combine(dir, "ffprobe.exe");
        engine.EnvironmentVariables["SIXCUT_NO_OPEN"] = "1"; // this launcher opens the window itself
        engine.EnvironmentVariables["SIXCUT_TRAY"] = "1";    // the app can say it keeps running after the window closes
        Process.Start(engine);
    }

    [STAThread]
    static void Main(string[] args)
    {
        bool background = Array.IndexOf(args, "--background") >= 0;
        bool first;
        using (var only = new Mutex(true, "Sixcut.Launcher", out first))
        {
            if (!first) { if (!background) OpenWindow(WindowUrl()); return; }

            if (PortOpen() && !IsSixcut())
            {
                MessageBox.Show("Another program is using port " + Port + ", which Sixcut needs.\n\nClose that program and start Sixcut again.", "Sixcut", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (!PortOpen())
            {
                try { StartEngine(AppDomain.CurrentDomain.BaseDirectory); }
                catch (Exception e)
                {
                    MessageBox.Show("Sixcut could not start.\n\n" + e.Message + "\n\nInstalling Sixcut again usually fixes this.", "Sixcut", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }
                for (int i = 0; i < 80 && !PortOpen(); i++) Thread.Sleep(250);
                if (!IsSixcut())
                {
                    MessageBox.Show("Sixcut could not start.\n\n" + LastLogLine() + "\n\nThe full record is in:\n" + Path.Combine(Data, "sixcut.log"), "Sixcut", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }
            }
            // A Sixcut that answers but does not accept this user's key belongs to someone else signed in to this PC.
            int probe;
            Http("GET", "/api/notices?after=2000000000", out probe);
            if (probe == 403)
            {
                MessageBox.Show("Sixcut is already running for another person signed in to this computer.\n\nAsk them to quit it (right-click its icon near the clock), then start Sixcut again.", "Sixcut", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (!background) OpenWindow(WindowUrl());

            Application.EnableVisualStyles();
            var menu = new ContextMenuStrip();
            menu.Items.Add("Open Sixcut", null, delegate { OpenWindow(WindowUrl()); });
            var autostart = new ToolStripMenuItem("Start with Windows") { Checked = StartsWithWindows() };
            autostart.Click += delegate { SetStartWithWindows(!autostart.Checked); autostart.Checked = StartsWithWindows(); };
            menu.Items.Add(autostart);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Quit Sixcut", null, delegate { Quit(); });

            tray = new NotifyIcon
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
                Text = "Sixcut is running. Scheduled posts go out.",
                ContextMenuStrip = menu,
                Visible = true,
            };
            tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) OpenWindow(WindowUrl()); };
            tray.BalloonTipClicked += delegate { OpenWindow(WindowUrl()); };

            // Said once: closing the window does not stop Sixcut, and this is where to stop it.
            string seen = Path.Combine(Data, "tray-seen");
            if (!background && !File.Exists(seen))
            {
                try { File.WriteAllText(seen, ""); } catch (Exception) { }
                tray.ShowBalloonTip(8000, "Sixcut keeps running here", "Closing the window does not stop it, so scheduled posts still go out. Right-click this icon to quit.", ToolTipIcon.None);
            }

            var timer = new System.Windows.Forms.Timer { Interval = 4000 };
            timer.Tick += delegate { Poll(); };
            timer.Start();
            Application.Run();
            tray.Visible = false;
        }
    }

    /// Shows what the engine has to report, and leaves the notification area when the engine has gone.
    static void Poll()
    {
        int status;
        string body = Http("GET", "/api/notices?after=" + lastNotice, out status);
        if (status <= 0)
        {
            // No answer in time can mean busy (a slow disk) or gone. The port itself tells which.
            if (status == 0 || !PortOpen()) { if (++misses >= 2) Application.Exit(); } // stopped from inside the app, or by an update
            return;
        }
        misses = 0;
        if (status != 200) return;
        if (string.IsNullOrEmpty(body)) { primed = true; return; }
        string[] lines = body.Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
        string title = null, text = null;
        foreach (string line in lines)
        {
            string[] part = line.Split('\t');
            int id;
            if (part.Length < 3 || !int.TryParse(part[0], out id)) continue;
            if (id > lastNotice) lastNotice = id;
            title = part[1];
            text = part[2];
        }
        if (!primed) { primed = true; return; }
        if (title == null) return;
        if (lines.Length > 1) text = text + "\n(and " + (lines.Length - 1) + " more)";
        tray.ShowBalloonTip(6000, title, text, ToolTipIcon.None);
    }

    /// The last thing the engine wrote down, without its timestamp, to show when it could not start.
    static string LastLogLine()
    {
        try
        {
            string[] lines = File.ReadAllLines(Path.Combine(Data, "sixcut.log"));
            for (int i = lines.Length - 1; i >= 0; i--)
            {
                string line = lines[i].Trim();
                if (line.Length == 0) continue;
                int space = line.IndexOf(' ');
                return space > 0 && line.Length > 20 && line[4] == '-' ? line.Substring(space + 1) : line;
            }
        }
        catch (Exception) { }
        return "It did not answer in time.";
    }

    static void Quit()
    {
        int status;
        Http("POST", "/api/quit", out status);
        if (status == 409)
        {
            MessageBox.Show("A post is uploading right now.\n\nQuit when it has finished, so it is not cut off halfway.", "Sixcut", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        Application.Exit();
    }

    static bool StartsWithWindows()
    {
        using (var key = Registry.CurrentUser.OpenSubKey(RunKey)) return key != null && key.GetValue("Sixcut") != null;
    }

    static void SetStartWithWindows(bool on)
    {
        using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
        {
            if (on) key.SetValue("Sixcut", "\"" + Application.ExecutablePath + "\" --background");
            else key.DeleteValue("Sixcut", false);
        }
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
