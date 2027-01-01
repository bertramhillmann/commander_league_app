/**
 * Card art for the table's emotes (utils/play), shown in place of their emoji. The emoji stay
 * as the fallback for an emote without a picture: the ping, and the tomato, which is thrown
 * as itself and lands as a splash (splat.svg).
 *
 * Pictures: assets/img/emotes/<emote id>.webp, square cuts (320 px) of these cards' art, with
 * the subject in the middle: on the table they show in a diamond, which hides the corners.
 *   nice    Turnabout (USG), Heather Hudson
 *   haha    Electric Revelation (MID), Liiga Smilshkalne
 *   wow     Miscast (M21), Steve Argyle
 *   think   Cayth, Famed Mechanist (M3C), Boell Oyino
 *   wait    Counterspell (LEA), Mark Poole
 *   sorry   Breath of Life (7ED), Roger Raupp
 *   rip     Grave Pact (8ED), Tony Szczudlo
 *   salt    Sudden Spoiling (TSP), Alan Pollack
 *   gg      Everflowing Chalice (40K), Álvaro Calvo Escudero
 *   deal    Truce (5ED), Donato Giancola
 *   coming  Prowess of the Fair (LRW), Jeremy Jarvis
 *   eyes    Evil Eye of Orms-by-Gore (LEG), Jesper Myrfors
 *   hurry   Sands of Time (VIS), Paul Lee
 */

const artModules = import.meta.glob('../assets/img/emotes/*.webp', { eager: true, import: 'default' }) as Record<string, string>

const art = new Map(Object.entries(artModules).map(([path, url]) => [path.split('/').pop()!.replace(/\.webp$/, ''), url]))

/** The picture of an emote; undefined when it has none and shows its emoji. */
export function emoteArt(emote: string): string | undefined {
  return art.get(emote)
}

/** Fetches every picture ahead of the first emote, so a bubble never pops up empty. */
export function preloadEmoteArt() {
  if (!import.meta.client) return
  for (const url of art.values()) new Image().src = url
}
