// STUB NON COMPILE (voir README.md). Stockage du jeton dans le Credential Manager (ADR-016 section 2).
// Jamais de fichier, registre, variable d'environnement, journal ou ligne de commande. Ne jamais journaliser la valeur.
using System.Runtime.InteropServices;
using System.Text;

namespace VersatechOs.Widgets;

internal sealed record StoredToken(string Value, DateTimeOffset? ExpiresAt);

internal static class CredentialStore
{
    public const string Target = "VersatechOS/ApiAccessToken";
    private const uint CredTypeGeneric = 1;
    private const uint CredPersistLocalMachine = 2;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Credential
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
    private static extern bool CredWrite(ref Credential credential, uint flags);

    [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredDelete(string target, uint type, uint flags);

    [DllImport("advapi32.dll")]
    private static extern void CredFree(IntPtr buffer);

    /// <summary>Lit le jeton. <c>null</c> = non configure (carte « non-configure »). Le commentaire porte l'expiration ISO 8601 (non secrete).</summary>
    public static StoredToken? Read()
    {
        if (!CredRead(Target, CredTypeGeneric, 0, out var pointer)) return null;
        try
        {
            var credential = Marshal.PtrToStructure<Credential>(pointer);
            var value = Marshal.PtrToStringUni(credential.CredentialBlob, (int)credential.CredentialBlobSize / 2);
            DateTimeOffset? expiresAt = DateTimeOffset.TryParse(credential.Comment, out var parsed) ? parsed : null;
            return string.IsNullOrEmpty(value) ? null : new StoredToken(value, expiresAt);
        }
        finally
        {
            CredFree(pointer);
        }
    }

    public static void Write(string token, DateTimeOffset expiresAt)
    {
        var blob = Encoding.Unicode.GetBytes(token);
        var handle = Marshal.AllocHGlobal(blob.Length);
        try
        {
            Marshal.Copy(blob, 0, handle, blob.Length);
            var credential = new Credential
            {
                Type = CredTypeGeneric,
                TargetName = Target,
                Comment = expiresAt.ToString("O"),
                CredentialBlobSize = (uint)blob.Length,
                CredentialBlob = handle,
                Persist = CredPersistLocalMachine,
                UserName = "versatech-os-widget",
            };
            if (!CredWrite(ref credential, 0)) throw new InvalidOperationException("Ecriture du Credential Manager refusee.");
        }
        finally
        {
            Array.Clear(blob);
            Marshal.FreeHGlobal(handle);
        }
    }

    public static void Delete() => CredDelete(Target, CredTypeGeneric, 0);
}
