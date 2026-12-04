namespace VersatechOs.DesktopWidget.Core;

/// <summary>Stockage du jeton. Implementation Windows : Credential Manager, cible <c>VersatechOS/ApiAccessToken</c>.</summary>
public interface ITokenStore
{
    /// <summary><c>null</c> : aucun jeton enregistre.</summary>
    string? Read();

    void Write(string token);

    void Delete();
}
