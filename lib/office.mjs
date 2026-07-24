import AdmZip from "adm-zip";
import mammoth from "mammoth";
import { readFileSync } from "node:fs";

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Extract text from all slides in a PPTX file.
 * Returns slide-by-slide content for targeted AI queries.
 */
export async function readPptx(filePath) {
  try {
    const zip = new AdmZip(filePath);
    const zipEntries = zip.getEntries();

    // Find slide entries
    const slideEntries = zipEntries.filter(entry =>
      entry.entryName.startsWith("ppt/slides/slide") &&
      entry.entryName.endsWith(".xml")
    );

    // Sort slides numerically: slide1.xml, slide2.xml ... slide10.xml
    slideEntries.sort((a, b) => {
      const matchA = a.entryName.match(/slide(\d+)\.xml/);
      const matchB = b.entryName.match(/slide(\d+)\.xml/);
      const numA = matchA ? parseInt(matchA[1], 10) : 0;
      const numB = matchB ? parseInt(matchB[1], 10) : 0;
      return numA - numB;
    });

    const slides = [];
    slideEntries.forEach((entry, idx) => {
      const xmlText = entry.getData().toString("utf-8");
      // Match text inside <a:t>...</a:t>
      const matches = xmlText.matchAll(/<a:t>([^<]*)<\/a:t>/g);
      const texts = [];
      for (const match of matches) {
        if (match[1]) {
          const clean = decodeXmlEntities(match[1].trim());
          if (clean) texts.push(clean);
        }
      }

      const slideNum = idx + 1;
      slides.push({
        slide: slideNum,
        title: texts[0] || `Slide ${slideNum}`,
        content: texts.join("\n").trim()
      });
    });

    return { totalSlides: slides.length, slides };
  } catch (err) {
    console.warn(`[Office Reader] PPTX parse note for ${filePath}: ${err.message}`);
    return { totalSlides: 0, slides: [] };
  }
}

/**
 * Get specific slides by number range.
 */
export async function readPptxSlides(filePath, startSlide = 1, endSlide = null) {
  const { totalSlides, slides } = await readPptx(filePath);
  const end = endSlide ? Math.min(endSlide, totalSlides) : totalSlides;
  return {
    totalSlides,
    requestedSlides: { start: startSlide, end },
    slides: slides.filter(s => s.slide >= startSlide && s.slide <= end)
  };
}

/**
 * Extract full text from a DOCX file.
 * Mammoth preserves headings, lists, and basic formatting.
 */
export async function readDocx(filePath) {
  const buffer = readFileSync(filePath);

  // Extract raw text
  const { value: rawText } = await mammoth.extractRawText({ buffer });

  // Split into sections by headings
  const lines = rawText.split("\n").filter(l => l.trim());
  const sections = [];
  let currentSection = { heading: "Introduction", content: [] };

  for (const line of lines) {
    // Basic heading detection: lines in all caps, less than 80 chars
    if (line === line.toUpperCase() && line.length < 80 && line.trim()) {
      if (currentSection.content.length) {
        sections.push({
          heading: currentSection.heading,
          content: currentSection.content.join("\n")
        });
      }
      currentSection = { heading: line.trim(), content: [] };
    } else {
      currentSection.content.push(line.trim());
    }
  }
  if (currentSection.content.length || currentSection.heading !== "Introduction") {
    sections.push({
      heading: currentSection.heading,
      content: currentSection.content.join("\n")
    });
  }

  return {
    filePath,
    totalSections: sections.length,
    fullText: rawText,
    sections
  };
}

/**
 * Read specific sections by index.
 */
export async function readDocxSection(filePath, sectionIndex) {
  const doc = await readDocx(filePath);
  return doc.sections[sectionIndex] || null;
}
