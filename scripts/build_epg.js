import fs from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { collectDirectv, escXml } from "./directv.js";

const PREFIX = "directv.uy.";
const PREVIOUS_URL = "https://raw.githubusercontent.com/ottlat/dtv.uy/gh-pages/epg.xml";

function renderChannel(c) {
  return '  <channel id="' + escXml(c.id) + '">\n' +
    '    <display-name>' + escXml(c.name) + '</display-name>\n' +
    (c.number ? '    <display-name>' + escXml(c.number) + '</display-name>\n' : '') +
    (c.icon ? '    <icon src="' + escXml(c.icon) + '" />\n' : '') +
    '  </channel>';
}
function renderProgramme(p) {
  return '  <programme start="' + p.start + '" stop="' + p.stop + '" channel="' + escXml(p.channel) + '">\n' +
    '    <title lang="es">' + escXml(p.title) + '</title>\n' +
    (p.desc ? '    <desc lang="es">' + escXml(p.desc) + '</desc>\n' : '') +
    '  </programme>';
}
function extractPrevious(xml) {
  const channels = xml.match(/<channel id="directv\.pe\.[^"]+">[\s\S]*?<\/channel>/g) || [];
  const programmes = xml.match(/<programme\b(?=[^>]*\bchannel="directv\.pe\.[^"]+")[^>]*>[\s\S]*?<\/programme>/g) || [];
  if (channels.length < 50 || programmes.length < 500) {
    throw new Error("La guía anterior no contiene una cobertura DIRECTV Uruguay suficiente.");
  }
  return { channelXml: channels.join("\n"), programmeXml: programmes.join("\n"), channels: channels.length, programmes: programmes.length };
}

await fs.mkdir("dist", { recursive: true });
let channelXml, programmeXml, channelCount, status = "actualizado";
let extractionError = null;
try {
  const data = await collectDirectv();
  const channels = data.channels.filter(c => c.id.startsWith(PREFIX));
  const ids = new Set(channels.map(c => c.id));
  if (channels.length < 50 || ids.size !== channels.length) throw new Error("IDs de canal duplicados o cobertura insuficiente.");
  const programmes = data.programmes.filter(p => p.channel.startsWith(PREFIX) && ids.has(p.channel));
  if (programmes.length < 500) throw new Error("Programación insuficiente o con canales no registrados.");
  channelXml = channels.map(renderChannel).join("\n");
  programmeXml = programmes.sort((a,b) => a.start.localeCompare(b.start) || a.channel.localeCompare(b.channel)).map(renderProgramme).join("\n");
  channelCount = channels.length;
} catch (error) {
  extractionError = error.message;
  console.error("Falló la extracción DIRECTV Uruguay:", extractionError);
  const response = await fetch(PREVIOUS_URL, { headers: { "user-agent": "ottlat-dtv-uy-epg/1.0" }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("No hay guía anterior publicada para respaldo; se cancela la publicación. Causa: " + extractionError);
  const previous = extractPrevious(await response.text());
  channelXml = previous.channelXml;
  programmeXml = previous.programmeXml;
  channelCount = previous.channels;
  status = "conservado";
}
const channelIds = new Set([...channelXml.matchAll(/<channel id="([^"]+)">/g)].map(m => m[1]));
if ([...channelIds].some(id => !id.startsWith(PREFIX))) throw new Error("Se detectó un ID ajeno a DIRECTV Uruguay.");
const programmeRows = [...programmeXml.matchAll(/<programme\b([^>]*)>/g)].map(m => {
  const attr = name => m[1].match(new RegExp("\\b" + name + '="([^"]+)"'))?.[1];
  return { channel: attr("channel"), start: attr("start"), stop: attr("stop") };
});
if (programmeRows.length < 500 || programmeRows.some(p => !p.channel?.startsWith(PREFIX) || !channelIds.has(p.channel) || !p.start || !p.stop || p.stop <= p.start)) {
  throw new Error("Validación XMLTV fallida: programa inválido, ID externo o canal inexistente.");
}
const groups = new Map();
for (const p of programmeRows) {
  if (!groups.has(p.channel)) groups.set(p.channel, []);
  groups.get(p.channel).push(p);
}
let overlaps = 0;
for (const rows of groups.values()) {
  rows.sort((a,b) => a.start.localeCompare(b.start));
  let furthest = null;
  for (const p of rows) {
    if (furthest && p.start < furthest.stop) overlaps++;
    if (!furthest || p.stop > furthest.stop) furthest = p;
  }
}
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE tv SYSTEM "xmltv.dtd">\n<tv generator-info-name="ottlat/dtv.uy" generator-info-url="https://github.com/ottlat/dtv.uy">\n' + channelXml + "\n" + programmeXml + "\n</tv>\n";
if (!xml.includes("</tv>")) throw new Error("XMLTV incompleto.");
const report = {
  generatedAt: new Date().toISOString(),
  source: "DIRECTV Uruguay",
  timezoneSource: "America/Montevideo (UTC-03:00)",
  outputTimezone: "UTC (+0000)",
  status,
  extractionError,
  totalChannels: channelCount,
  totalProgrammes: programmeRows.length,
  overlappingProgrammes: overlaps,
  channelIdPrefix: PREFIX,
  foreignCountryIds: 0
};
await fs.writeFile("dist/epg.xml", xml);
await fs.writeFile("dist/epg.xml.gz", gzipSync(Buffer.from(xml, "utf8")));
await fs.writeFile("dist/validation.json", JSON.stringify(report, null, 2));
console.log("DIRECTV Uruguay: " + channelCount + " canales, " + programmeRows.length + " programas, " + overlaps + " solapamientos; estado: " + status + ".");
