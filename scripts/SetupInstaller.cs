using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Threading;
using System.Reflection;
using Microsoft.Win32;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("NeXusWeb Setup & Upgrader")]
[assembly: AssemblyDescription("NeXusWeb Setup and In-Place Upgrader by Chevron Nexus Software")]
[assembly: AssemblyCompany("Chevron Nexus Software")]
[assembly: AssemblyProduct("NeXusWeb")]
[assembly: AssemblyCopyright("Copyright (C) 2026 Chevron Nexus Software")]
[assembly: AssemblyVersion("11.0.0.0")]
[assembly: AssemblyFileVersion("11.0.0.0")]

namespace ChevronNexus.NeXusWeb.Setup
{
    static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeleteFile(string lpFileName);

        public static void UnblockFile(string path)
        {
            try
            {
                if (File.Exists(path))
                {
                    DeleteFile(path + ":Zone.Identifier");
                }
            }
            catch { }
        }

        public static void UnblockDirectory(string dirPath)
        {
            try
            {
                if (Directory.Exists(dirPath))
                {
                    foreach (var file in Directory.GetFiles(dirPath, "*.*", SearchOption.AllDirectories))
                    {
                        UnblockFile(file);
                    }
                }
            }
            catch { }
        }

        [STAThread]
        static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            try { UnblockDirectory(AppDomain.CurrentDomain.BaseDirectory); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool isSilent = false;
            bool isUninstall = false;

            if (args != null)
            {
                foreach (var arg in args)
                {
                    string a = arg.Trim().ToUpperInvariant();
                    if (a == "/S" || a == "/SILENT" || a == "/UPDATE" || a == "-SILENT" || a == "--SILENT")
                    {
                        isSilent = true;
                    }
                    else if (a == "/UNINSTALL" || a == "-UNINSTALL" || a == "/U")
                    {
                        isUninstall = true;
                    }
                }
            }

            if (isUninstall)
            {
                RunUninstaller(isSilent);
                return;
            }

            if (isSilent)
            {
                RunSilentInstallOrUpgrade();
            }
            else
            {
                Application.Run(new MultiStepSetupForm());
            }
        }

        public static string GetDefaultInstallDir()
        {
            try
            {
                foreach (var sub in new[] { @"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V11", @"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V10.5" })
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(sub))
                    {
                        var loc = key != null ? key.GetValue("InstallLocation") as string : null;
                        if (!string.IsNullOrEmpty(loc) && Directory.Exists(loc)) return loc;
                    }
                }
            }
            catch { }
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return Path.Combine(localAppData, "ChevronNexus", "NeXusWeb-V11");
        }

        public static string GetInstalledExecutablePath(string dir)
        {
            if (string.IsNullOrEmpty(dir)) return string.Empty;
            string p0 = Path.Combine(dir, "NeXusWeb-V11.exe");
            if (File.Exists(p0)) return p0;
            string p1 = Path.Combine(dir, "NeXusWeb-V10.5.5.exe");
            if (File.Exists(p1)) return p1;
            string p2 = Path.Combine(dir, "NeXusWeb-V10.5.exe");
            if (File.Exists(p2)) return p2;
            string p3 = Path.Combine(dir, "NeXusWeb.exe");
            if (File.Exists(p3)) return p3;
            return p0;
        }

        public static bool IsExistingInstallation(string dir)
        {
            return Directory.Exists(dir) && File.Exists(GetInstalledExecutablePath(dir));
        }

        public static void TerminateRunningProcesses()
        {
            string[] procNames = new string[] { "NeXusWeb-V11", "NeXusWeb-V10.5.5", "NeXusWeb-V10.5", "NeXusWeb-V10", "NeXusWeb-V9", "NeXusWeb-V8", "NeXusWeb", "nexusweb" };
            foreach (var name in procNames)
            {
                try
                {
                    var procs = Process.GetProcessesByName(name);
                    foreach (var p in procs)
                    {
                        try
                        {
                            p.CloseMainWindow();
                            if (!p.WaitForExit(1500))
                            {
                                p.Kill();
                            }
                        }
                        catch { }
                    }
                }
                catch { }
            }
            Thread.Sleep(500);
        }

        public static void CreateShortcut(string shortcutPath, string targetPath, string description, string iconPath)
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType != null)
                {
                    dynamic shell = Activator.CreateInstance(shellType);
                    dynamic shortcut = shell.CreateShortcut(shortcutPath);
                    shortcut.TargetPath = targetPath;
                    shortcut.WorkingDirectory = Path.GetDirectoryName(targetPath);
                    shortcut.Description = description;
                    if (!string.IsNullOrEmpty(iconPath) && File.Exists(iconPath))
                    {
                        shortcut.IconLocation = iconPath + ",0";
                    }
                    shortcut.Save();
                }
            }
            catch { }
        }

        public static void RegisterUninstall(string installDir, string exePath)
        {
            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V10.5", false);
            }
            catch { }
            try
            {
                using (var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V11"))
                {
                    if (key != null)
                    {
                        string uninstExe = Path.Combine(installDir, "uninstaller.exe");
                        if (!File.Exists(uninstExe))
                        {
                            uninstExe = Path.Combine(installDir, "setup.exe");
                        }

                        key.SetValue("DisplayName", "NeXusWeb Browser v11.0.0");
                        key.SetValue("DisplayVersion", "11.0.0");
                        key.SetValue("Publisher", "Chevron Nexus Software");
                        key.SetValue("InstallLocation", installDir);
                        key.SetValue("DisplayIcon", exePath + ",0");
                        key.SetValue("UninstallString", "\"" + uninstExe + "\"");
                        key.SetValue("QuietUninstallString", "\"" + uninstExe + "\" /SILENT");
                        key.SetValue("URLInfoAbout", "https://github.com/ChevronNexus/NeXusWeb-Browser");
                        key.SetValue("HelpLink", "https://github.com/ChevronNexus/NeXusWeb-Browser/issues");
                        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                    }
                }
            }
            catch { }
        }

        public static void UnregisterUninstall()
        {
            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V10.5", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V9", false);
            }
            catch { }
        }

        private static void RunSilentInstallOrUpgrade()
        {
            try
            {
                string targetDir = GetDefaultInstallDir();
                TerminateRunningProcesses();

                if (!Directory.Exists(targetDir))
                {
                    Directory.CreateDirectory(targetDir);
                }

                // Clean up legacy Electron 28 binaries & files when upgrading from v10.5.5 in-place
                foreach (var oldFile in new[] {
                    "NeXusWeb-V10.5.5.exe", "NeXusWeb-V10.5.exe", "NeXusWeb-V10.exe",
                    "ffmpeg.dll", "d3dcompiler_47.dll", "libEGL.dll", "libGLESv2.dll",
                    "vk_swiftshader.dll", "vulkan-1.dll", "icudtl.dat", "snapshot_blob.bin",
                    "v8_context_snapshot.bin", "chrome_100_percent.pak", "chrome_200_percent.pak",
                    "resources.pak", "LICENSE.electron.txt", "LICENSES.chromium.html", "vk_swiftshader_icd.json"
                })
                {
                    try { File.Delete(Path.Combine(targetDir, oldFile)); } catch { }
                }
                foreach (var oldOld in Directory.GetFiles(targetDir, "*.old"))
                {
                    try { File.Delete(oldOld); } catch { }
                }
                foreach (var oldDir in new[] { "resources", "locales", "swiftshader" })
                {
                    try { if (Directory.Exists(Path.Combine(targetDir, oldDir))) Directory.Delete(Path.Combine(targetDir, oldDir), true); } catch { }
                }

                ExtractPayload(targetDir, null);

                string exePath = GetInstalledExecutablePath(targetDir);
                string desktopPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NeXusWeb.lnk");
                string startMenuPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NeXusWeb.lnk");
                string appIcoPath = Path.Combine(targetDir, "app.ico");

                try
                {
                    Image img = ImageFromBase64(LogoData.NeXusWebLogoBase64);
                    if (img != null)
                    {
                        using (var bmp = new Bitmap(img, new Size(256, 256)))
                        {
                            IntPtr hIcon = bmp.GetHicon();
                            using (var ico = Icon.FromHandle(hIcon))
                            using (var fs = new FileStream(appIcoPath, FileMode.Create))
                            {
                                ico.Save(fs);
                            }
                        }
                    }
                }
                catch { }

                string iconTarget = File.Exists(appIcoPath) ? appIcoPath : exePath;
                CreateShortcut(desktopPath, exePath, "NeXusWeb Browser by Chevron Nexus Software", iconTarget);
                CreateShortcut(startMenuPath, exePath, "NeXusWeb Browser by Chevron Nexus Software", iconTarget);
                RegisterUninstall(targetDir, iconTarget);

                try
                {
                    string currentExe = Process.GetCurrentProcess().MainModule.FileName;
                    string destSetup = Path.Combine(targetDir, "setup.exe");
                    if (!string.Equals(currentExe, destSetup, StringComparison.OrdinalIgnoreCase))
                    {
                        File.Copy(currentExe, destSetup, true);
                    }
                }
                catch { }
            }
            catch { }
        }

        private static void RunUninstaller(bool isSilent)
        {
            try
            {
                if (!isSilent)
                {
                    var res = MessageBox.Show(
                        "Are you sure you want to uninstall NeXusWeb?\r\n\r\nNote: Your bookmarks and browser data in your user profile will be preserved.",
                        "Uninstall NeXusWeb",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Question
                    );
                    if (res != DialogResult.Yes) return;
                }

                TerminateRunningProcesses();

                string installDir = GetDefaultInstallDir();
                string desktopPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NeXusWeb.lnk");
                string startMenuPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NeXusWeb.lnk");

                try { if (File.Exists(desktopPath)) File.Delete(desktopPath); } catch { }
                try { if (File.Exists(startMenuPath)) File.Delete(startMenuPath); } catch { }
                UnregisterUninstall();

                string tempBat = Path.Combine(Path.GetTempPath(), "nexus_uninstall.bat");
                string script = string.Format(
                    "@echo off\r\n" +
                    "timeout /t 2 /nobreak > NUL\r\n" +
                    "rmdir /s /q \"{0}\"\r\n" +
                    "del \"%~f0\"\r\n",
                    installDir
                );
                File.WriteAllText(tempBat, script);

                Process.Start(new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c \"" + tempBat + "\"",
                    CreateNoWindow = true,
                    UseShellExecute = false
                });

                if (!isSilent)
                {
                    var askFeedback = MessageBox.Show(
                        "NeXusWeb has been successfully uninstalled from your machine.\r\n\r\nWould you like to open our quick 30-second Google Feedback Form to help us improve?",
                        "Uninstall Complete — Feedback",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Information
                    );
                    if (askFeedback == DialogResult.Yes)
                    {
                        try
                        {
                            Process.Start("https://docs.google.com/forms/d/e/1FAIpQLScSfwjg2ci1Yb3R7c_TQQ60YLuBAnQWzNnFDA9SQDos7HgOEA/viewform?usp=publish-editor");
                        }
                        catch { }
                    }
                }
            }
            catch (Exception ex)
            {
                if (!isSilent)
                {
                    MessageBox.Show("Error during uninstall: " + ex.Message, "Uninstall Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            }
        }

        public static void ExtractPayload(string targetDir, Action<int, string> progressCallback)
        {
            if (progressCallback != null) progressCallback(10, "Searching for payload archive...");

            // 1. Check embedded resource first
            var assembly = Assembly.GetExecutingAssembly();
            Stream resourceStream = null;

            foreach (var resName in assembly.GetManifestResourceNames())
            {
                if (resName.EndsWith("app-payload.zip", StringComparison.OrdinalIgnoreCase))
                {
                    resourceStream = assembly.GetManifestResourceStream(resName);
                    break;
                }
            }

            if (resourceStream != null)
            {
                if (progressCallback != null) progressCallback(25, "Extracting application files...");
                using (var archive = new ZipArchive(resourceStream, ZipArchiveMode.Read))
                {
                    int count = archive.Entries.Count;
                    int current = 0;
                    string fullTargetDir = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                    foreach (var entry in archive.Entries)
                    {
                        current++;
                        string destPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName));
                        if (!destPath.StartsWith(fullTargetDir, StringComparison.OrdinalIgnoreCase)) continue;
                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destPath);
                        }
                        else
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                            try
                            {
                                entry.ExtractToFile(destPath, true);
                            }
                            catch (IOException)
                            {
                                // On Windows, a currently running updater.exe cannot be overwritten directly,
                                // but CAN be renamed out of the way so the new binary + remaining files extract cleanly.
                                try
                                {
                                    string oldBackup = destPath + ".old";
                                    if (File.Exists(oldBackup)) File.Delete(oldBackup);
                                    if (File.Exists(destPath)) File.Move(destPath, oldBackup);
                                    entry.ExtractToFile(destPath, true);
                                }
                                catch { }
                            }
                        }
                        int pct = 25 + (int)((current / (float)count) * 60);
                        if (progressCallback != null) progressCallback(pct, "Extracting: " + entry.Name);
                    }
                }
                return;
            }

            // 2. Check companion zip or companion folder next to setup.exe
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            string companionZip = Path.Combine(exeDir, "app-payload.zip");

            if (File.Exists(companionZip))
            {
                if (progressCallback != null) progressCallback(30, "Extracting payload archive...");
                using (var archive = ZipFile.OpenRead(companionZip))
                {
                    int count = archive.Entries.Count;
                    int current = 0;
                    string fullTargetDir = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                    foreach (var entry in archive.Entries)
                    {
                        current++;
                        string destPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName));
                        if (!destPath.StartsWith(fullTargetDir, StringComparison.OrdinalIgnoreCase)) continue;
                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destPath);
                        }
                        else
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                            try
                            {
                                entry.ExtractToFile(destPath, true);
                            }
                            catch (IOException)
                            {
                                // On Windows, a currently running updater.exe cannot be overwritten directly,
                                // but CAN be renamed out of the way so the new binary + remaining files extract cleanly.
                                try
                                {
                                    string oldBackup = destPath + ".old";
                                    if (File.Exists(oldBackup)) File.Delete(oldBackup);
                                    if (File.Exists(destPath)) File.Move(destPath, oldBackup);
                                    entry.ExtractToFile(destPath, true);
                                }
                                catch { }
                            }
                        }
                        int pct = 30 + (int)((current / (float)count) * 55);
                        if (progressCallback != null) progressCallback(pct, "Extracting: " + entry.Name);
                    }
                }
                return;
            }

            string sourceDir = Path.Combine(exeDir, "NeXusWeb-V10.5.5-win32-x64");
            if (Directory.Exists(sourceDir))
            {
                if (progressCallback != null) progressCallback(30, "Copying application binaries...");
                CopyDirectoryRecursive(sourceDir, targetDir, progressCallback);
                return;
            }

            throw new FileNotFoundException("Could not find NeXusWeb installation payload archive.");
        }

        private static void CopyDirectoryRecursive(string sourceDir, string targetDir, Action<int, string> progressCallback)
        {
            var files = Directory.GetFiles(sourceDir, "*.*", SearchOption.AllDirectories);
            int count = files.Length;
            int current = 0;

            foreach (string file in files)
            {
                current++;
                string relative = file.Substring(sourceDir.Length).TrimStart('\\', '/');
                string dest = Path.Combine(targetDir, relative);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                File.Copy(file, dest, true);

                int pct = 30 + (int)((current / (float)count) * 55);
                if (progressCallback != null) progressCallback(pct, "Copying: " + Path.GetFileName(file));
            }
        }

        public static Image ImageFromBase64(string b64)
        {
            try
            {
                if (!string.IsNullOrEmpty(b64))
                {
                    byte[] bytes = Convert.FromBase64String(b64);
                    using (var ms = new MemoryStream(bytes))
                    {
                        using (var temp = Image.FromStream(ms))
                        {
                            return new Bitmap(temp);
                        }
                    }
                }
            }
            catch { }
            return null;
        }

        public static GraphicsPath GetRoundedRectangle(Rectangle bounds, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            int diameter = radius * 2;
            Rectangle arc = new Rectangle(bounds.Location, new Size(diameter, diameter));

            path.AddArc(arc, 180, 90);
            arc.X = bounds.Right - diameter;
            path.AddArc(arc, 270, 90);
            arc.Y = bounds.Bottom - diameter;
            path.AddArc(arc, 0, 90);
            arc.X = bounds.Left;
            path.AddArc(arc, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    // ── Glassmorphism UI Components ──────────────────────────────────────
    public class GlassCardPanel : Panel
    {
        public int CornerRadius { get; set; }
        public Color GlassFillTop { get; set; }
        public Color GlassFillBottom { get; set; }
        public Color BorderGlowStart { get; set; }
        public Color BorderGlowEnd { get; set; }
        public bool ShowInnerSheen { get; set; }

        public GlassCardPanel()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            this.CornerRadius = 10;
            this.GlassFillTop = Color.FromArgb(160, 18, 26, 44);
            this.GlassFillBottom = Color.FromArgb(115, 11, 16, 30);
            this.BorderGlowStart = Color.FromArgb(85, 0, 212, 255);
            this.BorderGlowEnd = Color.FromArgb(30, 168, 85, 247);
            this.ShowInnerSheen = true;
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.ClientSize.Width - 1, this.ClientSize.Height - 1);
            if (rect.Width <= 2 || rect.Height <= 2) return;

            using (var path = Program.GetRoundedRectangle(rect, this.CornerRadius))
            {
                // Frosted glass background gradient
                using (var brush = new LinearGradientBrush(rect, this.GlassFillTop, this.GlassFillBottom, 60.0f))
                {
                    g.FillPath(brush, path);
                }

                // Top specular highlight sheen
                if (this.ShowInnerSheen && rect.Height > 16)
                {
                    Rectangle sheenRect = new Rectangle(rect.X + 2, rect.Y + 1, rect.Width - 4, Math.Min(20, rect.Height / 3));
                    using (var sheenPath = Program.GetRoundedRectangle(sheenRect, Math.Max(2, this.CornerRadius - 2)))
                    using (var sheenBrush = new LinearGradientBrush(sheenRect, Color.FromArgb(45, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), LinearGradientMode.Vertical))
                    {
                        g.FillPath(sheenBrush, sheenPath);
                    }
                }

                // Dual-stop refractive glass border
                using (var borderBrush = new LinearGradientBrush(rect, this.BorderGlowStart, this.BorderGlowEnd, 45.0f))
                using (var pen = new Pen(borderBrush, 1.2f))
                {
                    g.DrawPath(pen, path);
                }
            }
        }
    }

    public class GlassSidebarPanel : Panel
    {
        public GlassSidebarPanel()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width, this.Height);
            using (var brush = new LinearGradientBrush(rect, Color.FromArgb(220, 8, 11, 20), Color.FromArgb(240, 5, 7, 14), LinearGradientMode.Vertical))
            {
                g.FillRectangle(brush, rect);
            }

            // Sleek right glowing glass border
            using (var penBrush = new LinearGradientBrush(new Rectangle(this.Width - 1, 0, 1, this.Height), Color.FromArgb(70, 0, 212, 255), Color.FromArgb(20, 168, 85, 247), LinearGradientMode.Vertical))
            using (var pen = new Pen(penBrush, 1))
            {
                g.DrawLine(pen, this.Width - 1, 0, this.Width - 1, this.Height);
            }
        }
    }

    public class GlassFooterPanel : Panel
    {
        public GlassFooterPanel()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width, this.Height);
            using (var brush = new LinearGradientBrush(rect, Color.FromArgb(225, 7, 9, 16), Color.FromArgb(245, 5, 6, 12), LinearGradientMode.Vertical))
            {
                g.FillRectangle(brush, rect);
            }

            // Sleek top glowing border
            using (var penBrush = new LinearGradientBrush(new Rectangle(0, 0, this.Width, 1), Color.FromArgb(70, 0, 212, 255), Color.FromArgb(30, 168, 85, 247), LinearGradientMode.Horizontal))
            using (var pen = new Pen(penBrush, 1))
            {
                g.DrawLine(pen, 0, 0, this.Width, 0);
            }
        }
    }

    public class GlassStepItemPanel : Panel
    {
        public bool IsActive { get; set; }
        public bool IsCompleted { get; set; }

        public GlassStepItemPanel()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(1, 1, this.Width - 3, this.Height - 3);
            if (IsActive)
            {
                using (var path = Program.GetRoundedRectangle(rect, 8))
                {
                    // Active glowing cyan glass pill
                    using (var brush = new LinearGradientBrush(rect, Color.FromArgb(50, 0, 212, 255), Color.FromArgb(25, 0, 150, 255), LinearGradientMode.Vertical))
                    {
                        g.FillPath(brush, path);
                    }
                    using (var pen = new Pen(Color.FromArgb(140, 0, 212, 255), 1.2f))
                    {
                        g.DrawPath(pen, path);
                    }
                }
            }
            else if (IsCompleted)
            {
                using (var path = Program.GetRoundedRectangle(rect, 8))
                {
                    // Subtle emerald glass pill
                    using (var brush = new SolidBrush(Color.FromArgb(20, 34, 197, 94)))
                    {
                        g.FillPath(brush, path);
                    }
                    using (var pen = new Pen(Color.FromArgb(60, 34, 197, 94), 1.0f))
                    {
                        g.DrawPath(pen, path);
                    }
                }
            }
        }
    }

    // ── Custom Painted Glassmorphic Modern Progress Bar ───────────────────
    public class ModernProgressBar : Control
    {
        private int _value = 0;
        public int Value
        {
            get { return _value; }
            set
            {
                _value = Math.Max(0, Math.Min(100, value));
                this.Invalidate();
            }
        }

        public ModernProgressBar()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            this.Size = new Size(605, 18);
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);
            if (rect.Width <= 2 || rect.Height <= 2) return;

            // Glass Trough
            using (var path = Program.GetRoundedRectangle(rect, rect.Height / 2))
            {
                using (var bgBrush = new LinearGradientBrush(rect, Color.FromArgb(140, 10, 14, 24), Color.FromArgb(180, 6, 8, 16), LinearGradientMode.Vertical))
                {
                    g.FillPath(bgBrush, path);
                }
                using (var borderPen = new Pen(Color.FromArgb(50, 0, 212, 255), 1.0f))
                {
                    g.DrawPath(borderPen, path);
                }
            }

            // Glass Fill Pill
            if (_value > 0)
            {
                int fillWidth = (int)((this.Width - 4) * (_value / 100.0f));
                if (fillWidth > 6)
                {
                    Rectangle fillRect = new Rectangle(2, 2, fillWidth, this.Height - 4);
                    using (var fillPath = Program.GetRoundedRectangle(fillRect, Math.Max(3, fillRect.Height / 2)))
                    {
                        // Multi-stop neon cyan to violet gradient
                        using (var grad = new LinearGradientBrush(fillRect, Color.FromArgb(0, 212, 255), Color.FromArgb(168, 85, 247), LinearGradientMode.Horizontal))
                        {
                            ColorBlend blend = new ColorBlend();
                            blend.Colors = new Color[] {
                                Color.FromArgb(0, 212, 255),   // Cyan
                                Color.FromArgb(56, 189, 248),  // Sky Blue
                                Color.FromArgb(168, 85, 247)   // Purple
                            };
                            blend.Positions = new float[] { 0.0f, 0.5f, 1.0f };
                            grad.InterpolationColors = blend;
                            g.FillPath(grad, fillPath);
                        }

                        // Top Gloss Reflection
                        Rectangle glossRect = new Rectangle(fillRect.X, fillRect.Y, fillRect.Width, fillRect.Height / 2);
                        using (var glossPath = Program.GetRoundedRectangle(glossRect, Math.Max(2, glossRect.Height / 2)))
                        using (var glossBrush = new LinearGradientBrush(glossRect, Color.FromArgb(110, 255, 255, 255), Color.FromArgb(15, 255, 255, 255), LinearGradientMode.Vertical))
                        {
                            g.FillPath(glossBrush, glossPath);
                        }
                    }
                }
            }
        }
    }

    // ── Custom Modern Glassmorphic Button ─────────────────────────────────
    public class ModernButton : Button
    {
        public bool IsPrimary { get; set; }
        private bool isHovered = false;
        private bool isPressed = false;

        public ModernButton()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            this.FlatStyle = FlatStyle.Flat;
            this.FlatAppearance.BorderSize = 0;
            this.Cursor = Cursors.Hand;
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            this.Size = new Size(125, 38);
            this.BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            isHovered = true;
            this.Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            isHovered = false;
            isPressed = false;
            this.Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs mevent)
        {
            base.OnMouseDown(mevent);
            if (mevent.Button == MouseButtons.Left)
            {
                isPressed = true;
                this.Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs mevent)
        {
            base.OnMouseUp(mevent);
            isPressed = false;
            this.Invalidate();
        }

        protected override void OnPaint(PaintEventArgs pevent)
        {
            Graphics g = pevent.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);
            if (rect.Width <= 2 || rect.Height <= 2) return;

            using (var path = Program.GetRoundedRectangle(rect, 8))
            {
                if (!this.Enabled)
                {
                    using (var brush = new SolidBrush(Color.FromArgb(100, 16, 22, 34)))
                    using (var pen = new Pen(Color.FromArgb(40, 255, 255, 255), 1))
                    {
                        g.FillPath(brush, path);
                        g.DrawPath(pen, path);
                    }
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.FromArgb(90, 105, 130), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                    return;
                }

                if (IsPrimary)
                {
                    Color c1 = isHovered ? Color.FromArgb(56, 189, 248) : Color.FromArgb(0, 212, 255);
                    Color c2 = isHovered ? Color.FromArgb(14, 165, 233) : Color.FromArgb(2, 132, 199);
                    if (isPressed)
                    {
                        c1 = Color.FromArgb(2, 132, 199);
                        c2 = Color.FromArgb(3, 105, 161);
                    }

                    using (var brush = new LinearGradientBrush(rect, c1, c2, LinearGradientMode.Vertical))
                    {
                        g.FillPath(brush, path);
                    }

                    // Top specular highlight rim
                    Rectangle topRim = new Rectangle(rect.X + 2, rect.Y + 1, rect.Width - 4, rect.Height / 2);
                    using (var rimPath = Program.GetRoundedRectangle(topRim, 6))
                    using (var rimBrush = new LinearGradientBrush(topRim, Color.FromArgb(120, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), LinearGradientMode.Vertical))
                    {
                        g.FillPath(rimBrush, rimPath);
                    }

                    using (var borderPen = new Pen(Color.FromArgb(180, 255, 255, 255), 1.2f))
                    {
                        g.DrawPath(borderPen, path);
                    }

                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.FromArgb(5, 8, 15), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                }
                else
                {
                    // Glass Secondary Button
                    Color bg1 = isHovered ? Color.FromArgb(180, 28, 38, 62) : Color.FromArgb(130, 16, 22, 36);
                    Color bg2 = isHovered ? Color.FromArgb(140, 18, 25, 42) : Color.FromArgb(90, 10, 14, 24);
                    Color border1 = isHovered ? Color.FromArgb(160, 0, 212, 255) : Color.FromArgb(70, 0, 212, 255);
                    Color border2 = isHovered ? Color.FromArgb(120, 168, 85, 247) : Color.FromArgb(40, 168, 85, 247);

                    using (var brush = new LinearGradientBrush(rect, bg1, bg2, 45.0f))
                    {
                        g.FillPath(brush, path);
                    }

                    // Top Sheen
                    Rectangle topRim = new Rectangle(rect.X + 2, rect.Y + 1, rect.Width - 4, rect.Height / 2);
                    using (var rimPath = Program.GetRoundedRectangle(topRim, 6))
                    using (var rimBrush = new LinearGradientBrush(topRim, Color.FromArgb(50, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), LinearGradientMode.Vertical))
                    {
                        g.FillPath(rimBrush, rimPath);
                    }

                    using (var borderBrush = new LinearGradientBrush(rect, border1, border2, 45.0f))
                    using (var borderPen = new Pen(borderBrush, 1.0f))
                    {
                        g.DrawPath(borderPen, path);
                    }

                    Color textColor = isHovered ? Color.FromArgb(0, 212, 255) : Color.FromArgb(241, 245, 249);
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, textColor, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                }
            }
        }
    }

    // ── Main Setup & Upgrader Form ─────────────────────────────────────────
    public class MultiStepSetupForm : Form
    {
        private int currentStep = 1; // 1 to 4
        private const int TOTAL_STEPS = 4;

        // UI Containers
        private GlassSidebarPanel sidebarPanel;
        private Panel contentPanel;
        private GlassFooterPanel footerPanel;
        private ModernButton btnBack;
        private ModernButton btnNext;
        private ModernButton btnCancel;

        // Step Panels (4 Streamlined Layers)
        private Panel step1Panel;
        private Panel step2Panel;
        private Panel step3Panel;
        private Panel step4Panel;

        // Step 3 Controls (Destination & Install)
        private TextBox txtInstallDir;
        private ModernButton btnBrowse;
        private CheckBox chkDesktop;
        private CheckBox chkStartMenu;
        private CheckBox chkLaunch;
        private ModernProgressBar progressBar;
        private Label lblStatus;
        private Label lblPct;
        private bool isInstalling = false;
        private bool isUpgradeMode = false;
        private string targetDir;

        // Step Sidebar Labels
        private GlassStepItemPanel[] stepContainers = new GlassStepItemPanel[TOTAL_STEPS];
        private Label[] stepNumberLabels = new Label[TOTAL_STEPS];
        private Label[] stepTextLabels = new Label[TOTAL_STEPS];

        // Logos
        private Image chevronLogo;
        private Image nexuswebLogo;

        public MultiStepSetupForm()
        {
            this.targetDir = Program.GetDefaultInstallDir();
            this.isUpgradeMode = Program.IsExistingInstallation(targetDir);

            // Load high-res logos from Base64 constants
            this.chevronLogo = Program.ImageFromBase64(LogoData.ChevronNexusLogoBase64);
            this.nexuswebLogo = Program.ImageFromBase64(LogoData.NeXusWebLogoBase64);

            InitializeComponent();
            ShowStep(1);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            // Deep obsidian cosmos canvas
            using (var baseBrush = new SolidBrush(Color.FromArgb(6, 8, 14)))
            {
                g.FillRectangle(baseBrush, this.ClientRectangle);
            }

            // Radial Ambient Cyan Glow (Top Left)
            try
            {
                using (var path = new GraphicsPath())
                {
                    path.AddEllipse(-120, -100, 520, 520);
                    using (var pgb = new PathGradientBrush(path))
                    {
                        pgb.CenterColor = Color.FromArgb(45, 0, 212, 255);
                        pgb.SurroundColors = new Color[] { Color.FromArgb(0, 6, 8, 14) };
                        g.FillPath(pgb, path);
                    }
                }
            }
            catch { }

            // Radial Ambient Violet Glow (Bottom Right)
            try
            {
                using (var path = new GraphicsPath())
                {
                    path.AddEllipse(this.ClientSize.Width - 380, this.ClientSize.Height - 340, 520, 520);
                    using (var pgb = new PathGradientBrush(path))
                    {
                        pgb.CenterColor = Color.FromArgb(38, 168, 85, 247);
                        pgb.SurroundColors = new Color[] { Color.FromArgb(0, 6, 8, 14) };
                        g.FillPath(pgb, path);
                    }
                }
            }
            catch { }
        }

        private void InitializeComponent()
        {
            this.Text = isUpgradeMode
                ? "NeXusWeb v10.5.5 — Sovereign Browser Upgrader"
                : "NeXusWeb v10.5.5 — Sovereign Browser Setup";

            this.ClientSize = new Size(900, 600);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.MinimizeBox = true;
            this.BackColor = Color.FromArgb(6, 8, 14);
            this.ForeColor = Color.FromArgb(241, 245, 249);
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);

            // ── 1. Left Glass Sidebar (0, 0, 240, 535) ──────────────────────────
            sidebarPanel = new GlassSidebarPanel
            {
                Location = new Point(0, 0),
                Size = new Size(240, 535),
                Padding = new Padding(16, 20, 16, 20)
            };

            Label lblSideBrand = new Label
            {
                Text = "CHEVRON NEXUS",
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(18, 18),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            sidebarPanel.Controls.Add(lblSideBrand);

            Label lblSideProduct = new Label
            {
                Text = "NeXusWeb v10.5.5 Sovereign",
                Font = new Font("Segoe UI", 8.0f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(18, 42),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            sidebarPanel.Controls.Add(lblSideProduct);

            Panel sideDivider = new Panel
            {
                Location = new Point(18, 68),
                Size = new Size(204, 1),
                BackColor = Color.FromArgb(40, 0, 212, 255)
            };
            sidebarPanel.Controls.Add(sideDivider);

            string[] stepTitles = new string[] {
                "About ChevronNexus",
                "NeXusWeb Features",
                "Destination & Options",
                "Ready & Launch"
            };

            int stepY = 88;
            for (int i = 0; i < TOTAL_STEPS; i++)
            {
                GlassStepItemPanel stepItem = new GlassStepItemPanel
                {
                    Location = new Point(12, stepY),
                    Size = new Size(216, 54),
                    BackColor = Color.Transparent
                };

                Label lblNum = new Label
                {
                    Text = (i + 1).ToString(),
                    Location = new Point(8, 14),
                    Size = new Size(26, 26),
                    Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                    ForeColor = Color.FromArgb(148, 163, 184),
                    BackColor = Color.FromArgb(18, 24, 38),
                    TextAlign = ContentAlignment.MiddleCenter
                };

                Label lblText = new Label
                {
                    Text = stepTitles[i],
                    Location = new Point(42, 16),
                    Size = new Size(166, 22),
                    Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                    ForeColor = Color.FromArgb(148, 163, 184),
                    TextAlign = ContentAlignment.MiddleLeft,
                    BackColor = Color.Transparent
                };

                stepContainers[i] = stepItem;
                stepNumberLabels[i] = lblNum;
                stepTextLabels[i] = lblText;

                stepItem.Controls.Add(lblNum);
                stepItem.Controls.Add(lblText);
                sidebarPanel.Controls.Add(stepItem);

                stepY += 60;
            }

            this.Controls.Add(sidebarPanel);

            // ── 2. Bottom Glass Footer (0, 535, 900, 65) ────────────────────────
            footerPanel = new GlassFooterPanel
            {
                Location = new Point(0, 535),
                Size = new Size(900, 65),
                Padding = new Padding(24, 14, 24, 14)
            };

            btnCancel = new ModernButton
            {
                Text = "Cancel",
                Location = new Point(780, 14),
                Size = new Size(95, 36),
                IsPrimary = false
            };
            btnCancel.Click += (s, e) => this.Close();
            footerPanel.Controls.Add(btnCancel);

            btnNext = new ModernButton
            {
                Text = "Next >",
                Location = new Point(645, 14),
                Size = new Size(125, 36),
                IsPrimary = true
            };
            btnNext.Click += BtnNext_Click;
            footerPanel.Controls.Add(btnNext);

            btnBack = new ModernButton
            {
                Text = "< Back",
                Location = new Point(540, 14),
                Size = new Size(95, 36),
                IsPrimary = false,
                Enabled = false
            };
            btnBack.Click += (s, e) => ShowStep(currentStep - 1);
            footerPanel.Controls.Add(btnBack);

            this.Controls.Add(footerPanel);

            // ── 3. Main Content Panel (240, 0, 660, 535) ────────────────────────
            contentPanel = new Panel
            {
                Location = new Point(240, 0),
                Size = new Size(660, 535),
                BackColor = Color.Transparent,
                Padding = new Padding(28, 20, 28, 20)
            };
            this.Controls.Add(contentPanel);

            BuildStep1Panel();
            BuildStep2Panel();
            BuildStep3Panel();
            BuildStep4Panel();
        }

        // ═════════════════════════════════════════════════════════════════════
        // Step 1: About Chevron Nexus (Vision & Manifesto)
        // ═════════════════════════════════════════════════════════════════════
        private void BuildStep1Panel()
        {
            step1Panel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(660, 535),
                BackColor = Color.Transparent,
                Visible = false
            };

            PictureBox pic = new PictureBox
            {
                Location = new Point(24, 16),
                Size = new Size(84, 84),
                SizeMode = PictureBoxSizeMode.Zoom,
                Image = chevronLogo,
                BackColor = Color.Transparent
            };
            step1Panel.Controls.Add(pic);

            Label lblBadge = new Label
            {
                Text = "LOCAL-FIRST SOFTWARE • SOVEREIGN COMPUTING",
                Font = new Font("Segoe UI", 7.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(120, 16),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            step1Panel.Controls.Add(lblBadge);

            Label lblHeader = new Label
            {
                Text = "About ChevronNexus",
                Font = new Font("Segoe UI", 16.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(255, 255, 255),
                Location = new Point(118, 34),
                Size = new Size(510, 30),
                BackColor = Color.Transparent
            };
            step1Panel.Controls.Add(lblHeader);

            LinkLabel lnkWeb = new LinkLabel
            {
                Text = "🌐  www.ChevronNexus.com",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                LinkColor = Color.FromArgb(0, 212, 255),
                Location = new Point(120, 68),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            lnkWeb.LinkClicked += (s, e) =>
            {
                try { Process.Start("https://www.ChevronNexus.com"); } catch { }
            };
            step1Panel.Controls.Add(lnkWeb);

            Label lblSimpleIdea = new Label
            {
                Text = "Software made with a simple idea: Your computer should work for you.",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Italic),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(120, 90),
                Size = new Size(510, 20),
                BackColor = Color.Transparent
            };
            step1Panel.Controls.Add(lblSimpleIdea);

            // Glassmorphic Scrollable Content Box
            GlassCardPanel scrollBox = new GlassCardPanel
            {
                Location = new Point(24, 116),
                Size = new Size(612, 400),
                CornerRadius = 12,
                GlassFillTop = Color.FromArgb(135, 14, 19, 32),
                GlassFillBottom = Color.FromArgb(95, 8, 11, 20),
                BorderGlowStart = Color.FromArgb(65, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(25, 168, 85, 247),
                AutoScroll = true,
                Padding = new Padding(14)
            };

            int curY = 12;

            Label lblIntro = new Label
            {
                Text = "ChevronNexus is building a collection of local-first software designed to give you complete sovereignty over your devices, your local network, and your data.\r\n\r\n" +
                       "We believe useful software doesn't need remote cloud dependencies, forced telemetry subscriptions, or surveillance profiling. Everything you need is already sitting on your desk.",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Regular),
                ForeColor = Color.FromArgb(226, 232, 240),
                Location = new Point(12, curY),
                Size = new Size(565, 75),
                BackColor = Color.Transparent
            };
            scrollBox.Controls.Add(lblIntro);
            curY += 85;

            // What We Build Glass Card
            GlassCardPanel pWhatWeBuild = new GlassCardPanel
            {
                Location = new Point(12, curY),
                Size = new Size(565, 90),
                CornerRadius = 8,
                GlassFillTop = Color.FromArgb(140, 20, 28, 46),
                GlassFillBottom = Color.FromArgb(100, 12, 16, 28),
                BorderGlowStart = Color.FromArgb(70, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(30, 168, 85, 247),
                Padding = new Padding(12)
            };
            Label lblWbTitle = new Label
            {
                Text = "📦  WHAT WE BUILD",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(10, 8),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            Label lblWbDesc = new Label
            {
                Text = "Practical tools for everyday computing, developer workflows, local infrastructure, privacy, media streaming, and secure data storage.\r\n\r\n" +
                       "From local server discovery to memory sandboxes, our mission is to make your personal hardware more capable without limits.",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(203, 213, 225),
                Location = new Point(10, 28),
                Size = new Size(545, 54),
                BackColor = Color.Transparent
            };
            pWhatWeBuild.Controls.Add(lblWbTitle);
            pWhatWeBuild.Controls.Add(lblWbDesc);
            scrollBox.Controls.Add(pWhatWeBuild);
            curY += 100;

            // 4 Pillars as Glass Cards
            string[,] pillars = new string[,] {
                { "🏠  Local-First Processing", "We process all data directly on your hardware without remote telemetry." },
                { "🔒  Zero Data Profiling", "Your personal browsing data is never tracked, indexed, or sold." },
                { "⚡  Instant Performance", "Lightweight, hardware-accelerated, and strictly memory-compacted." },
                { "💎  Built to Last", "Long-term durable software that respects your workflow and machine resources." }
            };

            for (int i = 0; i < 4; i++)
            {
                GlassCardPanel pCard = new GlassCardPanel
                {
                    Location = new Point(12, curY),
                    Size = new Size(565, 48),
                    CornerRadius = 7,
                    GlassFillTop = Color.FromArgb(130, 18, 25, 42),
                    GlassFillBottom = Color.FromArgb(95, 12, 16, 28),
                    BorderGlowStart = Color.FromArgb(60, 168, 85, 247),
                    BorderGlowEnd = Color.FromArgb(20, 0, 212, 255),
                    Padding = new Padding(10, 6, 10, 6)
                };
                Label pTitle = new Label
                {
                    Text = pillars[i, 0],
                    Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                    ForeColor = Color.FromArgb(192, 132, 252),
                    Location = new Point(8, 6),
                    AutoSize = true,
                    BackColor = Color.Transparent
                };
                Label pDesc = new Label
                {
                    Text = pillars[i, 1],
                    Font = new Font("Segoe UI", 8.0f, FontStyle.Regular),
                    ForeColor = Color.FromArgb(203, 213, 225),
                    Location = new Point(8, 25),
                    Size = new Size(545, 18),
                    BackColor = Color.Transparent
                };
                pCard.Controls.Add(pTitle);
                pCard.Controls.Add(pDesc);
                scrollBox.Controls.Add(pCard);
                curY += 54;
            }

            // Team Note Glass Card
            GlassCardPanel pNote = new GlassCardPanel
            {
                Location = new Point(12, curY),
                Size = new Size(565, 95),
                CornerRadius = 8,
                GlassFillTop = Color.FromArgb(130, 16, 32, 28),
                GlassFillBottom = Color.FromArgb(90, 10, 20, 18),
                BorderGlowStart = Color.FromArgb(70, 34, 197, 94),
                BorderGlowEnd = Color.FromArgb(25, 0, 212, 255),
                Padding = new Padding(12)
            };
            Label pNoteTitle = new Label
            {
                Text = "✍️  A NOTE FROM CHEVRON NEXUS",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(34, 197, 94),
                Location = new Point(10, 8),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            Label pNoteDesc = new Label
            {
                Text = "Every release has the same goal: Build something useful, make it faster, and give you total control.\r\nThank you for choosing ChevronNexus.",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(226, 232, 240),
                Location = new Point(10, 28),
                Size = new Size(545, 60),
                BackColor = Color.Transparent
            };
            pNote.Controls.Add(pNoteTitle);
            pNote.Controls.Add(pNoteDesc);
            scrollBox.Controls.Add(pNote);
            curY += 105;

            step1Panel.Controls.Add(scrollBox);
            contentPanel.Controls.Add(step1Panel);
        }

        // ═════════════════════════════════════════════════════════════════════
        // Step 2: NeXusWeb Features (4 Signature Cards + Developer Engine)
        // ═════════════════════════════════════════════════════════════════════
        private void BuildStep2Panel()
        {
            step2Panel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(660, 535),
                BackColor = Color.Transparent,
                Visible = false
            };

            PictureBox pic = new PictureBox
            {
                Location = new Point(24, 16),
                Size = new Size(84, 84),
                SizeMode = PictureBoxSizeMode.Zoom,
                Image = nexuswebLogo,
                BackColor = Color.Transparent
            };
            step2Panel.Controls.Add(pic);

            Label lblBadge = new Label
            {
                Text = "FINAL ELECTRON RELEASE • VERSION 10.5.5",
                Font = new Font("Segoe UI", 7.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(192, 132, 252),
                Location = new Point(120, 16),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            step2Panel.Controls.Add(lblBadge);

            Label lblHeader = new Label
            {
                Text = "NeXusWeb Sovereign Browser",
                Font = new Font("Segoe UI", 16.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(255, 255, 255),
                Location = new Point(118, 34),
                Size = new Size(510, 30),
                BackColor = Color.Transparent
            };
            step2Panel.Controls.Add(lblHeader);

            Label lblSub = new Label
            {
                Text = "Virtual Sandbox • Privacy Tunnel • Port Radar • Developer Suite • Low-RAM",
                Font = new Font("Segoe UI", 8.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(120, 70),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            step2Panel.Controls.Add(lblSub);

            // Glassmorphic Scrollable Content Box
            GlassCardPanel scrollBox = new GlassCardPanel
            {
                Location = new Point(24, 116),
                Size = new Size(612, 400),
                CornerRadius = 12,
                GlassFillTop = Color.FromArgb(135, 14, 19, 32),
                GlassFillBottom = Color.FromArgb(95, 8, 11, 20),
                BorderGlowStart = Color.FromArgb(65, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(25, 168, 85, 247),
                AutoScroll = true,
                Padding = new Padding(14)
            };

            int curY = 12;

            // 4 Signature Cards (matching Browser Home Page)
            string[,] coreCards = new string[,] {
                { "🕶️  Virtual Sandbox (Private Den)", "100% RAM", "Volatile RAM-only browsing session. Auto-vaporizes all cookies, DOM storage, and cache on tab close with zero forensic disk remnants." },
                { "🛡️  Privacy Tunnel", "DIRECT", "Encrypted multi-region DNS & Proxy tunnels (Direct | NL | SG | US | UK | DE) for one-click localization testing and uncensored browsing." },
                { "📡  Port Radar", "DEV RADAR", "Real-time discovery of active local development servers (Vite: 5173, React: 3000, Django: 8000) with 1-click PID management." },
                { "💻  Developer Suite", "DEVTOOLS", "Integrated REST API workbench, multi-session shell terminal, live CSS inspector, and synchronized split-view." }
            };

            for (int i = 0; i < 4; i++)
            {
                GlassCardPanel cPanel = new GlassCardPanel
                {
                    Location = new Point(12, curY),
                    Size = new Size(565, 68),
                    CornerRadius = 8,
                    GlassFillTop = Color.FromArgb(140, 20, 28, 46),
                    GlassFillBottom = Color.FromArgb(100, 12, 16, 28),
                    BorderGlowStart = Color.FromArgb(80, 0, 212, 255),
                    BorderGlowEnd = Color.FromArgb(30, 168, 85, 247),
                    Padding = new Padding(10, 6, 10, 6)
                };

                Label cTitle = new Label
                {
                    Text = coreCards[i, 0],
                    Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                    ForeColor = Color.FromArgb(255, 255, 255),
                    Location = new Point(8, 8),
                    AutoSize = true,
                    BackColor = Color.Transparent
                };

                Label cBadge = new Label
                {
                    Text = coreCards[i, 1],
                    Font = new Font("Segoe UI", 7.0f, FontStyle.Bold),
                    ForeColor = Color.FromArgb(0, 212, 255),
                    BackColor = Color.FromArgb(12, 20, 36),
                    Location = new Point(485, 8),
                    Size = new Size(68, 18),
                    TextAlign = ContentAlignment.MiddleCenter
                };

                Label cDesc = new Label
                {
                    Text = coreCards[i, 2],
                    Font = new Font("Segoe UI", 8.0f, FontStyle.Regular),
                    ForeColor = Color.FromArgb(148, 163, 184),
                    Location = new Point(8, 28),
                    Size = new Size(545, 34),
                    BackColor = Color.Transparent
                };

                cPanel.Controls.Add(cTitle);
                cPanel.Controls.Add(cBadge);
                cPanel.Controls.Add(cDesc);
                scrollBox.Controls.Add(cPanel);
                curY += 74;
            }

            // Engine Highlights as Glass Cards
            string[,] extras = new string[,] {
                { "⚡  Ultra Low-RAM Sovereign Engine", "Strictly caps memory usage to under 150MB-250MB with continuous background working set compaction." },
                { "🛡️  Ad & Tracker Shield", "Built-in network filter with instant YouTube video ad-skipper and anti-fingerprint canvas spoofing." },
                { "📹  Floating Video HUD & Reader Mode", "Picture-in-Picture global player with snapshot exporter and distraction-free reader mode." }
            };

            for (int i = 0; i < extras.GetLength(0); i++)
            {
                GlassCardPanel fCard = new GlassCardPanel
                {
                    Location = new Point(12, curY),
                    Size = new Size(565, 52),
                    CornerRadius = 7,
                    GlassFillTop = Color.FromArgb(130, 18, 25, 42),
                    GlassFillBottom = Color.FromArgb(95, 12, 16, 28),
                    BorderGlowStart = Color.FromArgb(50, 56, 189, 248),
                    BorderGlowEnd = Color.FromArgb(20, 0, 212, 255),
                    Padding = new Padding(10, 6, 10, 6)
                };

                Label fTitle = new Label
                {
                    Text = extras[i, 0],
                    Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                    ForeColor = Color.FromArgb(56, 189, 248),
                    Location = new Point(8, 6),
                    AutoSize = true,
                    BackColor = Color.Transparent
                };

                Label fDesc = new Label
                {
                    Text = extras[i, 1],
                    Font = new Font("Segoe UI", 8.0f, FontStyle.Regular),
                    ForeColor = Color.FromArgb(203, 213, 225),
                    Location = new Point(8, 26),
                    Size = new Size(545, 20),
                    BackColor = Color.Transparent
                };

                fCard.Controls.Add(fTitle);
                fCard.Controls.Add(fDesc);
                scrollBox.Controls.Add(fCard);
                curY += 58;
            }

            step2Panel.Controls.Add(scrollBox);
            contentPanel.Controls.Add(step2Panel);
        }

        // ═════════════════════════════════════════════════════════════════════
        // Step 3: Destination, Options & Real-Time Installation
        // ═════════════════════════════════════════════════════════════════════
        private void BuildStep3Panel()
        {
            step3Panel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(660, 535),
                BackColor = Color.Transparent,
                Visible = false
            };

            Label lblTitle = new Label
            {
                Text = isUpgradeMode ? "NeXusWeb In-Place Upgrade (v10.5.5)" : "Installation Destination & Options",
                Font = new Font("Segoe UI", 16.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(28, 20),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            step3Panel.Controls.Add(lblTitle);

            Label lblSub = new Label
            {
                Text = isUpgradeMode
                    ? "Existing installation detected. Upgrades engine to v10.5.5 while preserving 100% of your personal data."
                    : "Select your destination folder and desktop shortcut preferences.",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(28, 54),
                Size = new Size(605, 32),
                BackColor = Color.Transparent
            };
            step3Panel.Controls.Add(lblSub);

            // Path Selection Glass Card
            GlassCardPanel pathCard = new GlassCardPanel
            {
                Location = new Point(28, 95),
                Size = new Size(605, 95),
                CornerRadius = 10,
                GlassFillTop = Color.FromArgb(145, 18, 25, 42),
                GlassFillBottom = Color.FromArgb(105, 10, 14, 26),
                BorderGlowStart = Color.FromArgb(80, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(30, 168, 85, 247),
                Padding = new Padding(14)
            };

            Label lblCardTitle = new Label
            {
                Text = "INSTALLATION DIRECTORY",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(12, 10),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            pathCard.Controls.Add(lblCardTitle);

            txtInstallDir = new TextBox
            {
                Text = targetDir,
                Location = new Point(14, 38),
                Size = new Size(475, 30),
                BackColor = Color.FromArgb(10, 14, 24),
                ForeColor = Color.FromArgb(241, 245, 249),
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Segoe UI", 10.0f, FontStyle.Regular)
            };
            pathCard.Controls.Add(txtInstallDir);

            btnBrowse = new ModernButton
            {
                Text = "Browse...",
                Location = new Point(498, 36),
                Size = new Size(92, 32),
                IsPrimary = false
            };
            btnBrowse.Click += (s, e) =>
            {
                using (var fbd = new FolderBrowserDialog())
                {
                    fbd.Description = "Select NeXusWeb installation destination folder:";
                    fbd.SelectedPath = txtInstallDir.Text;
                    if (fbd.ShowDialog() == DialogResult.OK)
                    {
                        txtInstallDir.Text = fbd.SelectedPath;
                    }
                }
            };
            pathCard.Controls.Add(btnBrowse);
            step3Panel.Controls.Add(pathCard);

            // Shortcut Options Glass Card
            GlassCardPanel optCard = new GlassCardPanel
            {
                Location = new Point(28, 205),
                Size = new Size(605, 140),
                CornerRadius = 10,
                GlassFillTop = Color.FromArgb(145, 18, 25, 42),
                GlassFillBottom = Color.FromArgb(105, 10, 14, 26),
                BorderGlowStart = Color.FromArgb(80, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(30, 168, 85, 247),
                Padding = new Padding(14)
            };

            Label lblOptTitle = new Label
            {
                Text = "INTEGRATION & SHORTCUTS",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(12, 10),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            optCard.Controls.Add(lblOptTitle);

            chkDesktop = new CheckBox
            {
                Text = "Create Desktop Shortcut",
                Checked = true,
                Location = new Point(16, 38),
                Size = new Size(320, 24),
                ForeColor = Color.FromArgb(226, 232, 240),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                Cursor = Cursors.Hand,
                BackColor = Color.Transparent
            };
            optCard.Controls.Add(chkDesktop);

            chkStartMenu = new CheckBox
            {
                Text = "Add to Windows Start Menu Programs",
                Checked = true,
                Location = new Point(16, 68),
                Size = new Size(360, 24),
                ForeColor = Color.FromArgb(226, 232, 240),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                Cursor = Cursors.Hand,
                BackColor = Color.Transparent
            };
            optCard.Controls.Add(chkStartMenu);

            chkLaunch = new CheckBox
            {
                Text = "Launch NeXusWeb immediately after setup completes",
                Checked = true,
                Location = new Point(16, 98),
                Size = new Size(450, 24),
                ForeColor = Color.FromArgb(0, 212, 255),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                BackColor = Color.Transparent
            };
            optCard.Controls.Add(chkLaunch);
            step3Panel.Controls.Add(optCard);

            // Progress bar and status (visible only during installation)
            progressBar = new ModernProgressBar
            {
                Location = new Point(28, 365),
                Size = new Size(605, 18),
                Visible = false
            };
            step3Panel.Controls.Add(progressBar);

            lblPct = new Label
            {
                Text = "0%",
                Location = new Point(560, 392),
                Size = new Size(70, 22),
                ForeColor = Color.FromArgb(0, 212, 255),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleRight,
                Visible = false,
                BackColor = Color.Transparent
            };
            step3Panel.Controls.Add(lblPct);

            lblStatus = new Label
            {
                Text = "Ready to install.",
                Location = new Point(28, 392),
                Size = new Size(520, 22),
                ForeColor = Color.FromArgb(148, 163, 184),
                Font = new Font("Segoe UI", 9.0f, FontStyle.Regular),
                Visible = false,
                BackColor = Color.Transparent
            };
            step3Panel.Controls.Add(lblStatus);

            contentPanel.Controls.Add(step3Panel);
        }

        // ═════════════════════════════════════════════════════════════════════
        // Step 4: Completion & Instant Launch
        // ═════════════════════════════════════════════════════════════════════
        private void BuildStep4Panel()
        {
            step4Panel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(660, 535),
                BackColor = Color.Transparent,
                Visible = false
            };

            PictureBox picLogo = new PictureBox
            {
                Image = this.nexuswebLogo,
                SizeMode = PictureBoxSizeMode.Zoom,
                Location = new Point(36, 24),
                Size = new Size(84, 84),
                BackColor = Color.Transparent
            };
            step4Panel.Controls.Add(picLogo);

            Label lblThanks = new Label
            {
                Text = "Setup Complete!",
                Font = new Font("Segoe UI", 18.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(0, 212, 255),
                Location = new Point(135, 24),
                Size = new Size(490, 36),
                BackColor = Color.Transparent
            };
            step4Panel.Controls.Add(lblThanks);

            Label lblDoneSub = new Label
            {
                Text = "NeXusWeb v10.5.5 is installed and ready on your computer.",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(138, 64),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            step4Panel.Controls.Add(lblDoneSub);

            // Completion Overview Glass Card
            GlassCardPanel cardPanel = new GlassCardPanel
            {
                Location = new Point(28, 125),
                Size = new Size(605, 365),
                CornerRadius = 12,
                GlassFillTop = Color.FromArgb(140, 18, 25, 42),
                GlassFillBottom = Color.FromArgb(100, 10, 14, 26),
                BorderGlowStart = Color.FromArgb(80, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(30, 168, 85, 247),
                Padding = new Padding(18)
            };

            Label lblNoteTitle = new Label
            {
                Text = "DIGITAL SOVEREIGNTY GUARANTEE",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(34, 197, 94),
                Location = new Point(14, 14),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            cardPanel.Controls.Add(lblNoteTitle);

            Label lblNote = new Label
            {
                Text = "NeXusWeb is engineered strictly local-first. Your bookmarks, tabs, notes, credentials, and browsing history will always remain securely in your hands on your own machine.\r\n\r\n" +
                       "Enjoy blazing-fast browsing, memory-efficient tabs, and built-in developer tools!",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(226, 232, 240),
                Location = new Point(14, 38),
                Size = new Size(575, 80),
                BackColor = Color.Transparent
            };
            cardPanel.Controls.Add(lblNote);

            GlassCardPanel pSummary = new GlassCardPanel
            {
                Location = new Point(14, 130),
                Size = new Size(575, 140),
                CornerRadius = 8,
                GlassFillTop = Color.FromArgb(130, 16, 26, 40),
                GlassFillBottom = Color.FromArgb(90, 10, 16, 26),
                BorderGlowStart = Color.FromArgb(70, 0, 212, 255),
                BorderGlowEnd = Color.FromArgb(25, 34, 197, 94),
                Padding = new Padding(14)
            };

            Label s1 = new Label { Text = "Installed Build: NeXusWeb v10.5.5 Stable (x64 Windows)", Location = new Point(14, 12), AutoSize = true, ForeColor = Color.FromArgb(0, 212, 255), Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), BackColor = Color.Transparent };
            Label s2 = new Label { Text = "Publisher: Chevron Nexus Software", Location = new Point(14, 40), AutoSize = true, ForeColor = Color.FromArgb(148, 163, 184), BackColor = Color.Transparent };
            Label s3 = new Label { Text = "Website: www.ChevronNexus.com", Location = new Point(14, 68), AutoSize = true, ForeColor = Color.FromArgb(148, 163, 184), BackColor = Color.Transparent };
            Label s4 = new Label { Text = "Privacy Guarantee: 100% Local-First & Zero Telemetry", Location = new Point(14, 96), AutoSize = true, ForeColor = Color.FromArgb(34, 197, 94), Font = new Font("Segoe UI", 9.0f, FontStyle.Bold), BackColor = Color.Transparent };

            pSummary.Controls.Add(s1);
            pSummary.Controls.Add(s2);
            pSummary.Controls.Add(s3);
            pSummary.Controls.Add(s4);
            cardPanel.Controls.Add(pSummary);

            step4Panel.Controls.Add(cardPanel);
            contentPanel.Controls.Add(step4Panel);
        }

        // ═════════════════════════════════════════════════════════════════════
        // Step Navigation Controller (4 Streamlined Steps)
        // ═════════════════════════════════════════════════════════════════════
        private void ShowStep(int step)
        {
            if (step < 1 || step > TOTAL_STEPS) return;
            currentStep = step;

            step1Panel.Visible = (step == 1);
            step2Panel.Visible = (step == 2);
            step3Panel.Visible = (step == 3);
            step4Panel.Visible = (step == 4);

            // Update Sidebar highlighting with Glass Capsule indicators
            for (int i = 0; i < TOTAL_STEPS; i++)
            {
                stepContainers[i].IsActive = (i + 1 == step);
                stepContainers[i].IsCompleted = (i + 1 < step);
                stepContainers[i].Invalidate();

                if (i + 1 == step)
                {
                    stepNumberLabels[i].ForeColor = Color.FromArgb(5, 8, 15);
                    stepNumberLabels[i].BackColor = Color.FromArgb(0, 212, 255);
                    stepTextLabels[i].ForeColor = Color.FromArgb(0, 212, 255);
                    stepTextLabels[i].Font = new Font("Segoe UI", 9.0f, FontStyle.Bold);
                }
                else if (i + 1 < step)
                {
                    stepNumberLabels[i].ForeColor = Color.FromArgb(255, 255, 255);
                    stepNumberLabels[i].BackColor = Color.FromArgb(34, 197, 94); // Completed Green
                    stepTextLabels[i].ForeColor = Color.FromArgb(34, 197, 94);
                    stepTextLabels[i].Font = new Font("Segoe UI", 8.5f, FontStyle.Regular);
                }
                else
                {
                    stepNumberLabels[i].ForeColor = Color.FromArgb(100, 116, 139);
                    stepNumberLabels[i].BackColor = Color.FromArgb(18, 24, 38);
                    stepTextLabels[i].ForeColor = Color.FromArgb(100, 116, 139);
                    stepTextLabels[i].Font = new Font("Segoe UI", 8.5f, FontStyle.Regular);
                }
            }

            btnBack.Enabled = (step > 1 && step < 4 && !isInstalling);

            if (step == 3)
            {
                btnNext.Text = isUpgradeMode ? "Upgrade Now" : "Install Now";
                btnNext.Enabled = !isInstalling;
            }
            else if (step == 4)
            {
                btnNext.Text = "Launch NeXusWeb";
                btnNext.Enabled = true;
                btnBack.Visible = false;
                btnCancel.Visible = false;
            }
            else
            {
                btnNext.Text = "Next >";
                btnNext.Enabled = true;
            }
        }

        private void BtnNext_Click(object sender, EventArgs e)
        {
            if (currentStep == 3)
            {
                StartInstallation();
            }
            else if (currentStep == 4)
            {
                string exePath = Program.GetInstalledExecutablePath(targetDir);
                if (chkLaunch.Checked && File.Exists(exePath))
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = exePath,
                            WorkingDirectory = targetDir,
                            UseShellExecute = true
                        });
                    }
                    catch { }
                }
                this.Close();
            }
            else
            {
                ShowStep(currentStep + 1);
            }
        }

        private void StartInstallation()
        {
            isInstalling = true;
            btnNext.Enabled = false;
            btnBack.Enabled = false;
            btnCancel.Enabled = false;
            btnBrowse.Enabled = false;
            txtInstallDir.ReadOnly = true;
            chkDesktop.Enabled = false;
            chkStartMenu.Enabled = false;
            chkLaunch.Enabled = false;

            progressBar.Visible = true;
            lblStatus.Visible = true;
            lblPct.Visible = true;

            this.targetDir = txtInstallDir.Text.Trim();
            if (string.IsNullOrEmpty(this.targetDir))
            {
                this.targetDir = Program.GetDefaultInstallDir();
            }

            Thread worker = new Thread(() =>
            {
                try
                {
                    UpdateStatus(5, "Closing any open NeXusWeb instances...");
                    Program.TerminateRunningProcesses();

                    UpdateStatus(15, "Preparing target installation directory...");
                    if (!Directory.Exists(targetDir))
                    {
                        Directory.CreateDirectory(targetDir);
                    }

                    Program.ExtractPayload(targetDir, (pct, status) =>
                    {
                        UpdateStatus(pct, status);
                    });

                    UpdateStatus(88, "Creating shortcuts and Windows integration...");
                    string exePath = Program.GetInstalledExecutablePath(targetDir);
                    string appIcoPath = Path.Combine(targetDir, "app.ico");

                    try
                    {
                        Image img = Program.ImageFromBase64(LogoData.NeXusWebLogoBase64);
                        if (img != null)
                        {
                            using (var bmp = new Bitmap(img, new Size(256, 256)))
                            {
                                IntPtr hIcon = bmp.GetHicon();
                                using (var ico = Icon.FromHandle(hIcon))
                                using (var fs = new FileStream(appIcoPath, FileMode.Create))
                                {
                                    ico.Save(fs);
                                }
                            }
                        }
                    }
                    catch { }

                    string iconTarget = File.Exists(appIcoPath) ? appIcoPath : exePath;

                    if (chkDesktop.Checked)
                    {
                        string desktopPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NeXusWeb.lnk");
                        Program.CreateShortcut(desktopPath, exePath, "NeXusWeb Browser by Chevron Nexus Software", iconTarget);
                    }

                    if (chkStartMenu.Checked)
                    {
                        string startMenuPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NeXusWeb.lnk");
                        Program.CreateShortcut(startMenuPath, exePath, "NeXusWeb Browser by Chevron Nexus Software", iconTarget);
                    }

                    Program.RegisterUninstall(targetDir, iconTarget);

                    try
                    {
                        string currentExe = Process.GetCurrentProcess().MainModule.FileName;
                        string destSetup = Path.Combine(targetDir, "setup.exe");
                        if (!string.Equals(currentExe, destSetup, StringComparison.OrdinalIgnoreCase))
                        {
                            File.Copy(currentExe, destSetup, true);
                        }
                    }
                    catch { }

                    Program.UnblockDirectory(targetDir);

                    UpdateStatus(100, isUpgradeMode ? "Upgrade complete! All user data preserved." : "Installation completed successfully!");

                    this.Invoke(new Action(() =>
                    {
                        isInstalling = false;
                        ShowStep(4);
                    }));
                }
                catch (Exception ex)
                {
                    this.Invoke(new Action(() =>
                    {
                        isInstalling = false;
                        lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                        lblStatus.Text = "Error: " + ex.Message;
                        btnCancel.Enabled = true;
                        btnBack.Enabled = true;
                        btnNext.Enabled = true;
                        MessageBox.Show("Installation failed: " + ex.Message, "Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }));
                }
            });

            worker.IsBackground = true;
            worker.Start();
        }

        private void UpdateStatus(int progress, string text)
        {
            if (this.IsDisposed || !this.IsHandleCreated) return;
            this.Invoke(new Action(() =>
            {
                int p = Math.Min(100, Math.Max(0, progress));
                progressBar.Value = p;
                lblPct.Text = p + "%";
                lblStatus.Text = text;
            }));
        }
    }
}

