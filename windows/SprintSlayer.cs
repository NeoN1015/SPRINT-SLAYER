using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Sprint Slayer")]
[assembly: AssemblyProduct("Sprint Slayer")]
[assembly: TargetFramework(".NETFramework,Version=v4.7.2")]
[assembly: AssemblyVersion("1.5.0.0")]

// One window that shows the app's own files, which are packed inside this exe.
static class Program
{
    static readonly Assembly Me = Assembly.GetExecutingAssembly();
    public static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SprintSlayer");

    public static byte[] Read(string name)
    {
        using (Stream s = Me.GetManifestResourceStream(name))
        {
            if (s == null) return null;
            byte[] b = new byte[s.Length];
            int at = 0, n;
            while (at < b.Length && (n = s.Read(b, at, b.Length - at)) > 0) at += n;
            return b;
        }
    }

    [STAThread]
    static void Main()
    {
        // Microsoft's web view libraries are packed inside the exe too.
        AppDomain.CurrentDomain.AssemblyResolve += (o, e) =>
        {
            byte[] b = Read("lib/" + new AssemblyName(e.Name).Name + ".dll");
            return b == null ? null : Assembly.Load(b);
        };
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Run();
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run()
    {
        Application.Run(new Window());
    }
}

class Window : Form
{
    const string Home = "https://sprintslayer.example/"; // .example is reserved, so it is never a real site
    readonly WebView2 view = new WebView2();

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    public Window()
    {
        Text = "Sprint Slayer";
        BackColor = Color.FromArgb(11, 7, 7);
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(400, 500);
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        ClientSize = new Size(Math.Min(1280, area.Width * 9 / 10), Math.Min(860, area.Height * 9 / 10 - 40));
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        // Opens filling the screen, unless it was last closed as a smaller window.
        if (!File.Exists(Small)) WindowState = FormWindowState.Maximized;
        Load += Start;
        FormClosing += (o, e) =>
        {
            try
            {
                Directory.CreateDirectory(Program.Data);
                if (full || WindowState != FormWindowState.Normal) File.Delete(Small);
                else File.WriteAllText(Small, "");
            }
            catch (Exception) { }
        };
        // F11 hides the title bar and taskbar. F11 again brings them back.
        view.KeyDown += (o, e) =>
        {
            if (e.KeyCode != Keys.F11) return;
            e.Handled = true;
            FullScreen(!full);
        };
    }

    static readonly string Small = Path.Combine(Program.Data, "small-window");
    bool full;
    FormWindowState before;

    void FullScreen(bool on)
    {
        full = on;
        if (on)
        {
            before = WindowState;
            WindowState = FormWindowState.Normal; // Windows only covers the taskbar when it maximises again
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = before;
        }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int on = 1;
        try { DwmSetWindowAttribute(Handle, 20, ref on, 4); } catch (Exception) { } // dark title bar
    }

    async void Start(object sender, EventArgs e)
    {
        try
        {
            string lib = Path.Combine(Program.Data, "lib-1");
            Directory.CreateDirectory(lib);
            string loader = Path.Combine(lib, "WebView2Loader.dll");
            byte[] want = Program.Read("lib/WebView2Loader.dll");
            if (!File.Exists(loader) || new FileInfo(loader).Length != want.Length) File.WriteAllBytes(loader, want);
            CoreWebView2Environment.SetLoaderDllFolderPath(lib);

            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "data"), null);
            await view.EnsureCoreWebView2Async(env);
            CoreWebView2 web = view.CoreWebView2;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
            web.WebResourceRequested += (o, a) =>
            {
                string path = Uri.UnescapeDataString(new Uri(a.Request.Uri).AbsolutePath).TrimStart('/');
                if (path == "") path = "index.html";
                byte[] body = Program.Read("site/" + path);
                a.Response = body == null
                    ? env.CreateWebResourceResponse(null, 404, "Not Found", "")
                    : env.CreateWebResourceResponse(new MemoryStream(body), 200, "OK",
                        "Content-Type: " + Kind(path) + "\r\nCache-Control: no-cache");
            };
            // Links in notes open in your normal browser, never inside the app.
            web.NewWindowRequested += (o, a) => { a.Handled = true; Open(a.Uri); };
            web.NavigationStarting += (o, a) =>
            {
                if (a.Uri.StartsWith(Home, StringComparison.OrdinalIgnoreCase)) return;
                a.Cancel = true;
                Open(a.Uri);
            };
            web.Navigate(Home + "index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show("Sprint Slayer needs Microsoft Edge WebView2, which is free. Open the download page?",
                "Sprint Slayer", MessageBoxButtons.YesNo) == DialogResult.Yes)
                Open("https://developer.microsoft.com/microsoft-edge/webview2/consumer/");
            Close();
        }
        catch (Exception x)
        {
            MessageBox.Show("Sprint Slayer could not start.\n\n" + x.Message, "Sprint Slayer");
            Close();
        }
    }

    static void Open(string link)
    {
        Uri u;
        if (!Uri.TryCreate(link, UriKind.Absolute, out u) || u.Scheme != "https") return;
        try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception) { }
    }

    static readonly Dictionary<string, string> Kinds = new Dictionary<string, string>
    {
        { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" },
        { ".css", "text/css; charset=utf-8" }, { ".png", "image/png" }, { ".woff2", "font/woff2" },
        { ".webmanifest", "application/manifest+json" },
    };

    static string Kind(string path)
    {
        string k;
        return Kinds.TryGetValue(Path.GetExtension(path), out k) ? k : "text/plain; charset=utf-8";
    }
}
