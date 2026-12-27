using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;
using ChevronNexus.NeXusWeb.Setup;

[assembly: AssemblyTitle("NeXusWeb Uninstaller")]
[assembly: AssemblyDescription("NeXusWeb Uninstaller by Chevron Nexus Software")]
[assembly: AssemblyCompany("Chevron Nexus Software")]
[assembly: AssemblyProduct("NeXusWeb")]
[assembly: AssemblyCopyright("Copyright (C) 2026 Chevron Nexus Software")]
[assembly: AssemblyVersion("10.5.5.0")]
[assembly: AssemblyFileVersion("10.5.5.0")]

namespace NeXusWeb.Uninstaller
{
    public class Program
    {
        public const string GOOGLE_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLScSfwjg2ci1Yb3R7c_TQQ60YLuBAnQWzNnFDA9SQDos7HgOEA/viewform?usp=publish-editor";
        private static bool isSilent = false;
        private static bool purgeData = false;

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        public static int Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (args != null)
            {
                foreach (var arg in args)
                {
                    if (arg.Equals("/SILENT", StringComparison.OrdinalIgnoreCase) ||
                        arg.Equals("-s", StringComparison.OrdinalIgnoreCase) ||
                        arg.Equals("--silent", StringComparison.OrdinalIgnoreCase))
                    {
                        isSilent = true;
                    }
                    if (arg.Equals("/PURGEDATA", StringComparison.OrdinalIgnoreCase) ||
                        arg.Equals("--purge", StringComparison.OrdinalIgnoreCase))
                    {
                        purgeData = true;
                    }
                }
            }

            string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');

            if (isSilent)
            {
                PerformUninstall(appDir, purgeData, true);
                return 0;
            }

            Application.Run(new ModernUninstallForm(appDir));
            return 0;
        }

        public static void PerformUninstall(string installDir, bool purgeUserData, bool silent)
        {
            try
            {
                // 1. Terminate all running browser processes
                KillRunningProcesses();

                // 2. Remove desktop and start menu shortcuts
                RemoveShortcuts();

                // 3. Remove Windows Registry uninstall keys & protocol handlers
                RemoveRegistryEntries();

                if (string.IsNullOrEmpty(installDir))
                {
                    installDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
                }
                if (purgeUserData)
                {
                    try
                    {
                        string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                        string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

                        string[] dataFolders = new string[] {
                            Path.Combine(appData, "nexusweb-v10-5-5"),
                            Path.Combine(appData, "nexusweb-v10-5"),
                            Path.Combine(appData, "nexusweb-v9"),
                            Path.Combine(appData, "NeXusWeb"),
                            Path.Combine(localAppData, "nexusweb-v10-5-5"),
                            Path.Combine(localAppData, "nexusweb-v10-5"),
                            Path.Combine(localAppData, "nexusweb-v9"),
                            Path.Combine(localAppData, "NeXusWeb")
                        };

                        foreach (var df in dataFolders)
                        {
                            if (Directory.Exists(df))
                            {
                                try { Directory.Delete(df, true); } catch { }
                            }
                        }
                    }
                    catch { }
                }

                // 5. Generate self-deleting cleanup script for install folder (guard against drive roots)
                string fullInstallDir = Path.GetFullPath(installDir).TrimEnd('\\', '/');
                if (fullInstallDir.Length > 3 && !string.Equals(fullInstallDir, Path.GetPathRoot(fullInstallDir).TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase) &&
                    fullInstallDir.IndexOf("NeXusWeb", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    string tempBat = Path.Combine(Path.GetTempPath(), "nexus_uninstall_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".bat");
                    string scriptContent = string.Format(
                        "@echo off\r\n" +
                        "timeout /t 1 /nobreak >nul\r\n" +
                        ":retry\r\n" +
                        "rmdir /s /q \"{0}\" >nul 2>&1\r\n" +
                        "if exist \"{0}\" (\r\n" +
                        "    timeout /t 1 /nobreak >nul\r\n" +
                        "    goto retry\r\n" +
                        ")\r\n" +
                        "del /f /q \"%~f0\" >nul 2>&1\r\n",
                        fullInstallDir
                    );

                    File.WriteAllText(tempBat, scriptContent, Encoding.ASCII);

                    var psi = new ProcessStartInfo
                    {
                        FileName = "cmd.exe",
                        Arguments = "/c \"" + tempBat + "\"",
                        CreateNoWindow = true,
                        UseShellExecute = false,
                        WindowStyle = ProcessWindowStyle.Hidden
                    };
                    Process.Start(psi);
                }
            }
            catch { }
        }

        public static void KillRunningProcesses()
        {
            string[] names = new[] { "NeXusWeb-V10.5.5", "NeXusWeb-V10.5", "NeXusWeb-V10", "NeXusWeb-V9", "NeXusWeb-V8", "NeXusWeb", "nexusweb" };
            foreach (string name in names)
            {
                try
                {
                    Process[] procs = Process.GetProcessesByName(name);
                    foreach (var p in procs)
                    {
                        try
                        {
                            p.Kill();
                            p.WaitForExit(1500);
                        }
                        catch { }
                    }
                }
                catch { }
            }
        }

        public static void RemoveShortcuts()
        {
            try
            {
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Windows\Start Menu\Programs");
                string commonStartMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms));

                string[] targets = new[]
                {
                    Path.Combine(desktop, "NeXusWeb.lnk"),
                    Path.Combine(desktop, "NeXusWeb V10.5.5.lnk"),
                    Path.Combine(desktop, "NeXusWeb V10.5.lnk"),
                    Path.Combine(desktop, "NeXusWeb V10.lnk"),
                    Path.Combine(desktop, "NeXusWeb V9.lnk"),
                    Path.Combine(desktop, "NeXusWeb V8.lnk"),
                    Path.Combine(startMenu, "NeXusWeb.lnk"),
                    Path.Combine(startMenu, "NeXusWeb V10.5.5.lnk"),
                    Path.Combine(startMenu, "NeXusWeb V10.5.lnk"),
                    Path.Combine(startMenu, "NeXusWeb V10.lnk"),
                    Path.Combine(startMenu, "NeXusWeb V9.lnk"),
                    Path.Combine(startMenu, "NeXusWeb V8.lnk"),
                    Path.Combine(startMenu, "Chevron Nexus Software", "NeXusWeb.lnk"),
                    Path.Combine(startMenu, "Chevron Nexus Software", "NeXusWeb V10.5.5.lnk"),
                    Path.Combine(startMenu, "Chevron Nexus Software", "NeXusWeb V10.5.lnk"),
                    Path.Combine(startMenu, "Chevron Nexus Software", "NeXusWeb V10.lnk"),
                    Path.Combine(startMenu, "Chevron Nexus Software", "NeXusWeb V9.lnk"),
                    Path.Combine(commonStartMenu, "NeXusWeb.lnk")
                };

                foreach (string t in targets)
                {
                    try
                    {
                        if (File.Exists(t)) File.Delete(t);
                    }
                    catch { }
                }

                string folder = Path.Combine(startMenu, "Chevron Nexus Software");
                if (Directory.Exists(folder) && Directory.GetFiles(folder).Length == 0)
                {
                    try { Directory.Delete(folder); } catch { }
                }
            }
            catch { }
        }

        public static void RemoveRegistryEntries()
        {
            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V10.5.5", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V10.5", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V9", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NeXusWeb-V8", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\ChevronNexus\NeXusWeb", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Clients\StartMenuInternet\NeXusWeb-V10.5.5", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Clients\StartMenuInternet\NeXusWeb-V10.5", false);
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Clients\StartMenuInternet\NeXusWeb-V9", false);
            }
            catch { }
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
    }

    // ── Modern Light Theme Styled Button ────────────────────────────────────
    public class ModernButton : Button
    {
        public enum ButtonStyle { PrimaryCyan, DangerRed, SecondaryLight, AccentPurple }
        public ButtonStyle Style { get; set; }
        private bool isHovered = false;

        public ModernButton()
        {
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            this.FlatStyle = FlatStyle.Flat;
            this.FlatAppearance.BorderSize = 0;
            this.Cursor = Cursors.Hand;
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            this.Size = new Size(130, 36);
            this.Style = ButtonStyle.SecondaryLight;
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
            this.Invalidate();
        }

        protected override void OnPaint(PaintEventArgs pevent)
        {
            Graphics g = pevent.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);
            using (var path = Program.GetRoundedRectangle(rect, 8))
            {
                if (!this.Enabled)
                {
                    using (var brush = new SolidBrush(Color.FromArgb(241, 245, 249)))
                    using (var pen = new Pen(Color.FromArgb(226, 232, 240)))
                    {
                        g.FillPath(brush, path);
                        g.DrawPath(pen, path);
                    }
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.FromArgb(148, 163, 184), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                    return;
                }

                if (Style == ButtonStyle.PrimaryCyan)
                {
                    Color c1 = isHovered ? Color.FromArgb(14, 165, 233) : Color.FromArgb(2, 132, 199);
                    Color c2 = isHovered ? Color.FromArgb(2, 132, 199) : Color.FromArgb(3, 105, 161);
                    using (var brush = new LinearGradientBrush(rect, c1, c2, LinearGradientMode.Vertical))
                    {
                        g.FillPath(brush, path);
                    }
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                }
                else if (Style == ButtonStyle.DangerRed)
                {
                    Color c1 = isHovered ? Color.FromArgb(239, 68, 68) : Color.FromArgb(220, 38, 38);
                    Color c2 = isHovered ? Color.FromArgb(220, 38, 38) : Color.FromArgb(185, 28, 28);
                    using (var brush = new LinearGradientBrush(rect, c1, c2, LinearGradientMode.Vertical))
                    {
                        g.FillPath(brush, path);
                    }
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                }
                else if (Style == ButtonStyle.AccentPurple)
                {
                    Color c1 = isHovered ? Color.FromArgb(168, 85, 247) : Color.FromArgb(147, 51, 234);
                    Color c2 = isHovered ? Color.FromArgb(147, 51, 234) : Color.FromArgb(126, 34, 206);
                    using (var brush = new LinearGradientBrush(rect, c1, c2, LinearGradientMode.Vertical))
                    {
                        g.FillPath(brush, path);
                    }
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                }
                else // SecondaryLight
                {
                    Color bg = isHovered ? Color.FromArgb(241, 245, 249) : Color.White;
                    Color border = isHovered ? Color.FromArgb(148, 163, 184) : Color.FromArgb(203, 213, 225);
                    using (var brush = new SolidBrush(bg))
                    using (var pen = new Pen(border, 1))
                    {
                        g.FillPath(brush, path);
                        g.DrawPath(pen, path);
                    }
                    TextRenderer.DrawText(g, this.Text, this.Font, rect, Color.FromArgb(30, 41, 59), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                }
            }
        }
    }

    // ── Custom Rounded White Card Panel ─────────────────────────────────────
    public class ModernWhiteCard : Panel
    {
        public int CornerRadius { get; set; }
        public Color BorderColor { get; set; }
        public Color CardBackColor { get; set; }

        public ModernWhiteCard()
        {
            this.CornerRadius = 10;
            this.BorderColor = Color.FromArgb(226, 232, 240);
            this.CardBackColor = Color.White;
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);
            using (var path = Program.GetRoundedRectangle(rect, CornerRadius))
            {
                using (var brush = new SolidBrush(CardBackColor))
                {
                    g.FillPath(brush, path);
                }
                using (var pen = new Pen(BorderColor, 1))
                {
                    g.DrawPath(pen, path);
                }
            }
            base.OnPaint(e);
        }
    }

    // ── Custom Pill Badge Label ─────────────────────────────────────────────
    public class PillBadge : Control
    {
        public Color BadgeColor { get; set; }
        public Color TextColor { get; set; }

        public PillBadge()
        {
            this.BadgeColor = Color.FromArgb(254, 226, 226);
            this.TextColor = Color.FromArgb(185, 28, 28);
            this.SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            this.Font = new Font("Segoe UI", 7.5f, FontStyle.Bold);
            this.Size = new Size(200, 22);
            this.BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            Rectangle rect = new Rectangle(0, 0, this.Width - 1, this.Height - 1);
            using (var path = Program.GetRoundedRectangle(rect, 5))
            {
                using (var brush = new SolidBrush(BadgeColor))
                {
                    g.FillPath(brush, path);
                }
            }

            TextRenderer.DrawText(g, this.Text, this.Font, rect, TextColor, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }

    // ── Modern 2-Step Crystal White Uninstaller Form ────────────────────────
    public class ModernUninstallForm : Form
    {
        private string installDir;
        private Panel step1Panel;
        private Panel step2Panel;
        private CheckBox chkPurge;
        private Image nexuswebLogo;

        public ModernUninstallForm(string dir)
        {
            this.installDir = dir;
            try
            {
                this.nexuswebLogo = Program.ImageFromBase64(LogoData.NeXusWebLogoBase64);
            }
            catch { }

            InitializeUI();
            ShowStep(1);
        }

        private void InitializeUI()
        {
            this.Text = "NeXusWeb Sovereign Browser — Uninstall & Feedback";
            this.ClientSize = new Size(720, 520);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.MinimizeBox = true;
            this.BackColor = Color.FromArgb(248, 250, 252); // Modern Windows 11 Slate 50
            this.ForeColor = Color.FromArgb(15, 23, 42);     // Deep Slate 900
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            BuildStep1Panel();
            BuildStep2Panel();
        }

        private void BuildStep1Panel()
        {
            step1Panel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(720, 520),
                BackColor = Color.FromArgb(248, 250, 252),
                Visible = true
            };

            // Top Brand Header Card
            ModernWhiteCard headerCard = new ModernWhiteCard
            {
                Location = new Point(24, 16),
                Size = new Size(672, 86),
                CardBackColor = Color.White,
                BorderColor = Color.FromArgb(226, 232, 240),
                CornerRadius = 12
            };

            PictureBox pic = new PictureBox
            {
                Location = new Point(16, 12),
                Size = new Size(60, 60),
                SizeMode = PictureBoxSizeMode.Zoom,
                Image = this.nexuswebLogo,
                BackColor = Color.Transparent
            };
            headerCard.Controls.Add(pic);

            PillBadge badge = new PillBadge
            {
                Text = "UNINSTALLATION ASSISTANT • V10.5.5",
                Location = new Point(88, 12),
                Size = new Size(210, 20),
                BadgeColor = Color.FromArgb(254, 226, 226),
                TextColor = Color.FromArgb(185, 28, 28)
            };
            headerCard.Controls.Add(badge);

            Label lblTitle = new Label
            {
                Text = "Uninstall NeXusWeb Browser",
                Font = new Font("Segoe UI", 15.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                Location = new Point(86, 34),
                Size = new Size(570, 28),
                BackColor = Color.Transparent
            };
            headerCard.Controls.Add(lblTitle);

            Label lblSub = new Label
            {
                Text = "We're sorry to see you go. Please confirm below to proceed with removal.",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                Location = new Point(88, 60),
                Size = new Size(570, 20),
                BackColor = Color.Transparent
            };
            headerCard.Controls.Add(lblSub);
            step1Panel.Controls.Add(headerCard);

            // Card 1: Directory details
            ModernWhiteCard card1 = new ModernWhiteCard
            {
                Location = new Point(24, 114),
                Size = new Size(672, 122),
                CardBackColor = Color.White,
                BorderColor = Color.FromArgb(226, 232, 240),
                CornerRadius = 12
            };

            Label lblCard1Title = new Label
            {
                Text = "TARGET DIRECTORY TO BE REMOVED",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(2, 132, 199), // Cyan/Blue
                Location = new Point(18, 14),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            card1.Controls.Add(lblCard1Title);

            // Path inner container
            Panel pathBox = new Panel
            {
                Location = new Point(18, 38),
                Size = new Size(636, 34),
                BackColor = Color.FromArgb(241, 245, 249),
                BorderStyle = BorderStyle.None
            };
            Label lblPath = new Label
            {
                Text = "  " + installDir,
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(30, 41, 59),
                Location = new Point(8, 8),
                Size = new Size(620, 20),
                BackColor = Color.Transparent
            };
            pathBox.Controls.Add(lblPath);
            card1.Controls.Add(pathBox);

            Label lblNote = new Label
            {
                Text = "All binaries, runtime engines, and desktop shortcuts will be safely uninstalled from your machine.",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                Location = new Point(18, 82),
                Size = new Size(636, 26),
                BackColor = Color.Transparent
            };
            card1.Controls.Add(lblNote);
            step1Panel.Controls.Add(card1);

            // Card 2: User Data retention
            ModernWhiteCard card2 = new ModernWhiteCard
            {
                Location = new Point(24, 248),
                Size = new Size(672, 136),
                CardBackColor = Color.White,
                BorderColor = Color.FromArgb(226, 232, 240),
                CornerRadius = 12
            };

            Label lblCard2Title = new Label
            {
                Text = "USER PROFILE & BROWSING DATA",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(124, 58, 237), // Rich Violet
                Location = new Point(18, 14),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            card2.Controls.Add(lblCard2Title);

            chkPurge = new CheckBox
            {
                Text = "Also permanently delete my bookmarks, passwords, extensions, and cached data",
                Checked = false,
                Location = new Point(20, 42),
                Size = new Size(630, 26),
                ForeColor = Color.FromArgb(15, 23, 42),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                BackColor = Color.Transparent
            };
            card2.Controls.Add(chkPurge);

            Panel hintBox = new Panel
            {
                Location = new Point(20, 76),
                Size = new Size(632, 44),
                BackColor = Color.FromArgb(248, 250, 252),
                BorderStyle = BorderStyle.None
            };
            Label lblDataHint = new Label
            {
                Text = "💡  Leave unchecked if you plan to re-install NeXusWeb in the future to keep your preferences and bookmarks intact.",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                Location = new Point(8, 8),
                Size = new Size(616, 30),
                BackColor = Color.Transparent
            };
            hintBox.Controls.Add(lblDataHint);
            card2.Controls.Add(hintBox);

            step1Panel.Controls.Add(card2);

            // Bottom Footer Bar
            Panel footer = new Panel
            {
                Location = new Point(0, 448),
                Size = new Size(720, 72),
                BackColor = Color.White
            };

            Panel footerBorder = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(720, 1),
                BackColor = Color.FromArgb(226, 232, 240)
            };
            footer.Controls.Add(footerBorder);

            Label lblFooterNote = new Label
            {
                Text = "Chevron Nexus Software • Verified Authenticode Release",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(24, 26),
                AutoSize = true
            };
            footer.Controls.Add(lblFooterNote);

            ModernButton btnCancel = new ModernButton
            {
                Text = "Cancel",
                Location = new Point(420, 18),
                Size = new Size(105, 38),
                Style = ModernButton.ButtonStyle.SecondaryLight
            };
            btnCancel.Click += (s, e) => this.Close();
            footer.Controls.Add(btnCancel);

            ModernButton btnProceed = new ModernButton
            {
                Text = "Uninstall NeXusWeb",
                Location = new Point(535, 18),
                Size = new Size(160, 38),
                Style = ModernButton.ButtonStyle.DangerRed
            };
            btnProceed.Click += (s, e) =>
            {
                btnProceed.Enabled = false;
                btnCancel.Enabled = false;
                btnProceed.Text = "Uninstalling...";

                Thread t = new Thread(() =>
                {
                    Program.PerformUninstall(installDir, chkPurge.Checked, false);
                    this.Invoke(new Action(() =>
                    {
                        ShowStep(2);
                    }));
                });
                t.IsBackground = true;
                t.Start();
            };
            footer.Controls.Add(btnProceed);

            step1Panel.Controls.Add(footer);
            this.Controls.Add(step1Panel);
        }

        private void BuildStep2Panel()
        {
            step2Panel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(720, 520),
                BackColor = Color.FromArgb(248, 250, 252),
                Visible = false
            };

            // Top Header Card
            ModernWhiteCard headerCard = new ModernWhiteCard
            {
                Location = new Point(24, 16),
                Size = new Size(672, 86),
                CardBackColor = Color.White,
                BorderColor = Color.FromArgb(226, 232, 240),
                CornerRadius = 12
            };

            PictureBox pic = new PictureBox
            {
                Location = new Point(16, 12),
                Size = new Size(60, 60),
                SizeMode = PictureBoxSizeMode.Zoom,
                Image = this.nexuswebLogo,
                BackColor = Color.Transparent
            };
            headerCard.Controls.Add(pic);

            PillBadge badge = new PillBadge
            {
                Text = "✓  UNINSTALLATION COMPLETE",
                Location = new Point(88, 12),
                Size = new Size(190, 20),
                BadgeColor = Color.FromArgb(220, 252, 231),
                TextColor = Color.FromArgb(21, 128, 61)
            };
            headerCard.Controls.Add(badge);

            Label lblTitle = new Label
            {
                Text = "Help Us Make NeXusWeb Better",
                Font = new Font("Segoe UI", 15.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                Location = new Point(86, 34),
                Size = new Size(570, 28),
                BackColor = Color.Transparent
            };
            headerCard.Controls.Add(lblTitle);

            Label lblSub = new Label
            {
                Text = "NeXusWeb has been successfully uninstalled. We'd love your 30-second feedback!",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Regular),
                ForeColor = Color.FromArgb(100, 116, 139),
                Location = new Point(88, 60),
                Size = new Size(570, 20),
                BackColor = Color.Transparent
            };
            headerCard.Controls.Add(lblSub);
            step2Panel.Controls.Add(headerCard);

            // Feedback Card
            ModernWhiteCard feedbackCard = new ModernWhiteCard
            {
                Location = new Point(24, 114),
                Size = new Size(672, 320),
                CardBackColor = Color.White,
                BorderColor = Color.FromArgb(226, 232, 240),
                CornerRadius = 12
            };

            Label lblCardHeader = new Label
            {
                Text = "  FEEDBACK SURVEY",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                ForeColor = Color.FromArgb(2, 132, 199),
                Location = new Point(18, 14),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            feedbackCard.Controls.Add(lblCardHeader);

            Label lblCardDesc = new Label
            {
                Text = "Your feedback helps us fix bugs, optimize startup speed, reduce RAM usage, and build tools developers love.",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Regular),
                ForeColor = Color.FromArgb(71, 85, 105),
                Location = new Point(18, 36),
                Size = new Size(636, 24),
                BackColor = Color.Transparent
            };
            feedbackCard.Controls.Add(lblCardDesc);

            // Reasons Checkboxes
            Label lblReasonTitle = new Label
            {
                Text = "Why did you decide to uninstall NeXusWeb today?",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(124, 58, 237),
                Location = new Point(18, 66),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            feedbackCard.Controls.Add(lblReasonTitle);

            string[] reasons = new string[] {
                "⚡ Performance or RAM usage concerns",
                "🔌 Missing extensions or specific developer tools",
                " Encountered a bug or compatibility issue",
                " Switching back to Chrome, Edge, or Brave",
                "🧪 Just testing it out temporarily"
            };

            int reasonY = 88;
            for (int i = 0; i < reasons.Length; i++)
            {
                CheckBox chk = new CheckBox
                {
                    Text = reasons[i],
                    Location = new Point(22, reasonY),
                    Size = new Size(500, 22),
                    ForeColor = Color.FromArgb(30, 41, 59),
                    Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                    Cursor = Cursors.Hand,
                    BackColor = Color.Transparent
                };
                feedbackCard.Controls.Add(chk);
                reasonY += 23;
            }

            // Google Form Action Box
            ModernWhiteCard googleFormBox = new ModernWhiteCard
            {
                Location = new Point(18, 218),
                Size = new Size(636, 82),
                CardBackColor = Color.FromArgb(240, 249, 255), // Light Sky Tint
                BorderColor = Color.FromArgb(186, 230, 253),
                CornerRadius = 10
            };

            Label lblFormText = new Label
            {
                Text = "Official Google Feedback Form:",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(3, 105, 161),
                Location = new Point(14, 14),
                AutoSize = true,
                BackColor = Color.Transparent
            };
            googleFormBox.Controls.Add(lblFormText);

            LinkLabel lnkForm = new LinkLabel
            {
                Text = " Open Google Form in Browser (Click Here)",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                LinkColor = Color.FromArgb(2, 132, 199),
                Location = new Point(14, 40),
                AutoSize = true,
                Cursor = Cursors.Hand,
                BackColor = Color.Transparent
            };
            lnkForm.LinkClicked += (s, e) =>
            {
                try { Process.Start(Program.GOOGLE_FORM_URL); } catch { }
            };
            googleFormBox.Controls.Add(lnkForm);

            ModernButton btnOpenForm = new ModernButton
            {
                Text = "Open Google Form â†—",
                Location = new Point(445, 20),
                Size = new Size(175, 40),
                Style = ModernButton.ButtonStyle.PrimaryCyan
            };
            btnOpenForm.Click += (s, e) =>
            {
                try { Process.Start(Program.GOOGLE_FORM_URL); } catch { }
            };
            googleFormBox.Controls.Add(btnOpenForm);

            feedbackCard.Controls.Add(googleFormBox);
            step2Panel.Controls.Add(feedbackCard);

            // Bottom Footer
            Panel footer = new Panel
            {
                Location = new Point(0, 448),
                Size = new Size(720, 72),
                BackColor = Color.White
            };

            Panel footerBorder = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(720, 1),
                BackColor = Color.FromArgb(226, 232, 240)
            };
            footer.Controls.Add(footerBorder);

            Label lblThankYou = new Label
            {
                Text = "Thank you for trying NeXusWeb! — Chevron Nexus Software",
                Font = new Font("Segoe UI", 8.5f, FontStyle.Italic),
                ForeColor = Color.FromArgb(100, 116, 139),
                Location = new Point(24, 26),
                AutoSize = true
            };
            footer.Controls.Add(lblThankYou);

            ModernButton btnFinish = new ModernButton
            {
                Text = "Finish & Close",
                Location = new Point(555, 18),
                Size = new Size(140, 38),
                Style = ModernButton.ButtonStyle.PrimaryCyan
            };
            btnFinish.Click += (s, e) => this.Close();
            footer.Controls.Add(btnFinish);

            step2Panel.Controls.Add(footer);
            this.Controls.Add(step2Panel);
        }

        private void ShowStep(int step)
        {
            step1Panel.Visible = (step == 1);
            step2Panel.Visible = (step == 2);
        }
    }
}

