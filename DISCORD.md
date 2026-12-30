# Discord rollout for LCL 2027

## Betrieb und Freigabe

1. Im Discord Developer Portal die Rücksprungadresse exakt registrieren. Die App erwartet den öffentlichen HTTPS-Ursprung der jeweiligen Installation mit dem Pfad `/api/discord/callback`. Lokal lautet die Adresse `http://localhost:3003/api/discord/callback`. OAuth im selben angemeldeten Browser abschließen. Für Capacitor mit separatem Sitzungsspeicher im Browser anmelden und dort unter Account beginnen. Keine Sitzungstoken in Links übertragen. Am Reverse Proxy die Query-Parameter des Callbacks aus Zugriffsprotokollen ausschließen.
2. In der privaten Prozessumgebung des Node-Servers die Werte aus der folgenden Tabelle setzen. Bei Start über Node 22 kann der Betreiber die Datei mit `node --env-file=.env .output/server/index.mjs` einlesen. Gültige Anwendungs- und Server-IDs zusammen mit einem Bot-Token aktivieren die Integration unabhängig vom Umgebungsnamen. Auch Entwicklungs- und CI-Server können damit echte Discord-Aktionen auslösen. Dort für Offline-Tests den Bot-Token weglassen. Keine Variablen in public oder Build-Argumenten. Ein dauerhafter Nitro-Prozess und MongoDB mit Transaktionen und Indexrechten sind erforderlich.
3. Die Rollen von oben nach unten prüfen. League Director mit Administrator, technische Rolle ohne Administrator, Judge, Bot ohne Administrator, League Member, @everyone. Bestehende manuelle Mitgliedsrollen vor der Umstellung prüfen. Die App entfernt nur von ihr verwaltete Rollen. Nur der Bot verwaltet League Member. Der Bot braucht Manage Roles auf Serverebene und Create Invite für den freiwilligen Beitritt. Keine alten Einladungslinks mehr in der App. Frühere Links bei Bedarf in Discord widerrufen.
4. In THE ARENA allen View Channel und Connect erlauben. Speak, Video, Voice Activity und Soundboard für Zuschauer sperren. Judge und Bot dürfen sprechen und Video nutzen. Dem Bot zusätzlich Manage Channels und Manage Permissions erlauben. Keine zusätzlichen Sprachfreigaben für die technische Rolle. Admin Lounge separat kontrollieren.
5. Privaten Textkanal für @everyone sperren. Dem Bot View Channel, Send Messages und Embed Links erteilen. Optional ausschließlich der technischen Rolle View Channel und Read Message History erlauben. Schreib-, Thread-, Reaktions- und Verwaltungsrechte verweigern. Zum Entzug erst den Kanalzugriff entfernen und dann die optionale ID leeren. Mitglieder mit weiteren Rollen separat prüfen.
6. Zunächst auf einer isolierten Installation mit Testkonten prüfen. Für die folgenden Befehle im Checkout die private Umgebung laden und ausschließlich im Terminal des Betreibers `discordOperator=live` setzen. Die Befehle verwenden das lokal installierte jiti. Vor jeder Freigabe Server, Anwendung, Rollen, Kategorie, Log und Bot mit den tatsächlichen IDs vergleichen.

| Variable | Verwendung |
| --- | --- |
| discordGuildId | Server |
| discordApplicationId | OAuth Client ID und Bot |
| discordArenaCategoryId | Kategorie |
| discordMemberRoleId | League Member |
| discordJudgeRoleId | Judge |
| discordLogChannelId | Privater Textkanal |
| discordTechnicalAdminRoleId | Optionaler Leser, sonst leer |
| discordBotToken | Bot-Zugang |
| discordClientSecret | OAuth-Zugang |
| discordRedirectUri | Exakte registrierte Rücksprungadresse |

Alle IDs als Dezimalzeichenfolgen übergeben. Die Prüfung liegt in `server/discord/config.ts`. Beim Start liest der gebaute Nitro-Server zusätzlich die Datei `.env` im Projektordner neben `.output` (Node 20.12+ oder 22 empfohlen). Bereits gesetzte Prozessvariablen haben Vorrang. Die Datei darf nicht öffentlich abrufbar sein. Nach einer Änderung genügt für die Werte aus der Datei ein Neustart mit `pm2 restart cmd-2027`. Für die CLI die Umgebung weiterhin explizit laden.

```sh
npx --no-install jiti scripts/discord.ts check
npx --no-install jiti scripts/discord.ts preview
npx --no-install jiti scripts/discord.ts test CONFIRMATION
```

Check und Preview lesen nur. Test sendet genau eine Nachricht an den geprüften Kanal mit dem aktuellen Bestätigungscode aus Check. Der Code wechselt alle fünf Minuten. Bei unklarem Ausgang zuerst den Kanal kontrollieren. Für die Raumprobe zusätzlich discordRehearsalMembers mit vier Mitglieds-IDs und einer fünften Zuschauer-ID kommasepariert setzen.

```sh
npx --no-install jiti scripts/discord.ts prepare confirm
npx --no-install jiti scripts/discord.ts inspect confirm
npx --no-install jiti scripts/discord.ts cleanup confirm
```

Zwischen Inspect und Cleanup mit echten Konten testen. Die technische Rolle einmal als Zuschauer und einmal am Tisch prüfen. Judge darf immer sprechen. Mit einem normalen Konto Account → Discord, Ablehnen, Beitreten, Regeln, Set dormant, Reactivate, freiwilligen Austritt und erneuten Beitritt prüfen. Spiel starten, spät verknüpfen, neu verbinden, pausieren und fortsetzen. Link und Log bei Spielende prüfen. Nach Spielende (auch nach Verwerfen und nach einem Neustart) bleibt der Raum, solange noch ein Spieler vom Tisch darin ist, und verschwindet etwa 15 Sekunden, nachdem der letzte gegangen ist. War niemand vom Tisch drin, verschwindet er gleich bei Spielende. Papierergebnisse, Chat und Pod-Einladungen separat prüfen.

## Recovery

Set discordCleanupOnly=true on all application processes and restart to pause provisioning while continuing cleanup, roles and delivery. Keep the current worker running until outstanding games finish and cleanup drains. Before rollback, check for terminal receipts in runningGameStates and drain them before starting older code. Preserve discordRooms, discordLinks, discordAttempts and discordTests. Review pending approvals, managed roles and active rooms before changing application, guild or badge. Resolve managed badges against the original installation first. Preserve the original category and Judge for open games.

A creation marker without a channel ID requires manual Discord audit-log review. Never adopt or delete a channel by name. Verify bot, creation time, guild, parent and exact channel ID independently. After resolving the external outcome, repair only the matching room record under maintenance with workers stopped. A sending marker with an unresolved result requires private message history review. Retire that specific event and marker together after review. Never replay it to a changed audience. Jobs are held on uncertainty. Historical invitation data remains inert.

Run offline tests with `npx --no-install jiti tests/discord.test.ts`. These fixtures do not exercise live Discord, browser cookies, real MongoDB concurrency, proxy behavior or hosting configuration.
