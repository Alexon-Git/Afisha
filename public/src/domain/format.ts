export type Attendance = 'offline' | 'online' | 'mixed' | null;

const ONLINE = /онлайн|online|zoom|вебинар|webinar|трансляц|видеоконференц|teams|google meet/i;
const MIXED = /гибрид|hybrid|очно\s*(?:и|\/|-)\s*онлайн|онлайн\s*(?:и|\/|-)\s*очно|офлайн\s*(?:и|\/|\+)\s*онлайн|онлайн\s*(?:и|\/|\+)\s*офлайн/i;
// A physical venue needs an explicit street/venue/house marker; digits alone (a date, a room code, a phone) and a bare city name are not enough.
const PHYSICAL = /(?:^|[\s,.])(?:ул|улица|пр|просп|проспект|пер|переулок|наб|набережная|бул|бульвар|ш|шоссе|пл|площадь|мкр|д|дом|корп|стр)(?:[\s.,]|$)/i;
const PLACEHOLDER = /^\s*(?:уточняется|уточняйте|не указано|—|-)\s*$/i;

/**
 * Conservative attendance mode from the only field the public model has (`location`, free text).
 * Returns null when the format cannot be established, so the property is omitted rather than guessed.
 * A venue and an online marker together are only 'mixed' when the text says so explicitly.
 */
export function attendanceMode(location: string): Attendance {
  if (!location || PLACEHOLDER.test(location)) return null;
  const online = ONLINE.test(location);
  const physical = PHYSICAL.test(location.replace(ONLINE, ' '));
  if (MIXED.test(location)) return 'mixed';
  if (online && physical) return null;
  if (online) return 'online';
  return physical ? 'offline' : null;
}
