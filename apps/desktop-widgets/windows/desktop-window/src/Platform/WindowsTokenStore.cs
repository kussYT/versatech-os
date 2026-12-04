using System.Runtime.InteropServices;
using System.Text;
using VersatechOs.DesktopWidget.Core;

namespace VersatechOs.DesktopWidget.Platform;

/// <summary>
/// Jeton <c>cockpit.read</c> dans le Credential Manager Windows (ADR-016 section 2), cible <c>VersatechOS/ApiAccessToken</c>,
/// persistance locale a la machine (propre au compte Windows, non itinerante). Jamais de fichier, de registre, de variable
/// d'environnement, de journal ni de ligne de commande. La valeur n'est jamais journalisee.
/// </summary>
internal sealed class WindowsTokenStore : ITokenStore
{
    public const string Target = "VersatechOS/ApiAccessToken";
    public const string UserName = "versatech-os-widget";

    private const uint CredTypeGeneric = 1;
    private const uint CredPersistLocalMachine = 2;
    private const int MaxTokenChars = 1024;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CREDENTIAL
    {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string? Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string? TargetAlias;
        public string? UserName;
    }

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, uint type, uint flags, out IntPtr credential);

    [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredWrite(ref CREDENTIAL credential, uint flags);

    [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredDelete(string target, uint type, uint flags);

    [DllImport("advapi32.dll")]
    private static extern void CredFree(IntPtr buffer);

    public string? Read()
    {
        if (!CredRead(Target, CredTypeGeneric, 0, out var pointer)) return null;
        try
        {
            var credential = Marshal.PtrToStructure<CREDENTIAL>(pointer);
            if (credential.CredentialBlob == IntPtr.Zero || credential.CredentialBlobSize < 2) return null;
            var value = Marshal.PtrToStringUni(credential.CredentialBlob, (int)credential.CredentialBlobSize / 2);
            return string.IsNullOrWhiteSpace(value) ? null : value;
        }
        finally
        {
            CredFree(pointer);
        }
    }

    public void Write(string token)
    {
        if (!CockpitFetcher.IsPlausibleToken(token) || token.Length > MaxTokenChars)
            throw new ArgumentException("Jeton invalide.", nameof(token));

        var blob = Encoding.Unicode.GetBytes(token);
        var memory = Marshal.AllocHGlobal(blob.Length);
        try
        {
            Marshal.Copy(blob, 0, memory, blob.Length);
            var credential = new CREDENTIAL
            {
                Type = CredTypeGeneric,
                TargetName = Target,
                CredentialBlobSize = (uint)blob.Length,
                CredentialBlob = memory,
                Persist = CredPersistLocalMachine,
                UserName = UserName,
            };
            if (!CredWrite(ref credential, 0))
                throw new InvalidOperationException($"Ecriture du Credential Manager refusee (code {Marshal.GetLastWin32Error()}).");
        }
        finally
        {
            Array.Clear(blob);
            for (var i = 0; i < blob.Length; i++) Marshal.WriteByte(memory, i, 0);
            Marshal.FreeHGlobal(memory);
        }
    }

    private const int ErrorNotFound = 1168;

    public void Delete()
    {
        if (CredDelete(Target, CredTypeGeneric, 0)) return;
        var error = Marshal.GetLastWin32Error();
        // Aucun jeton enregistre : l'etat voulu est deja atteint. Toute autre erreur doit etre visible.
        if (error != ErrorNotFound) throw new System.ComponentModel.Win32Exception(error);
    }
}
