import fs from 'fs';
import path from 'path';

interface ExcalidrawElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: 'hachure' | 'cross-hatch' | 'solid';
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  roughness: number;
  opacity: number;
  groupIds: string[];
  frameId: null;
  roundness: { type: number } | null;
  seed: number;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  boundElements: any[] | null;
  updated: number;
  link: null;
  locked: boolean;
  text?: string;
  fontSize?: number;
  fontFamily?: number;
  textAlign?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  baseline?: number;
  containerId?: string | null;
  originalText?: string;
  points?: [number, number][];
  lastCommittedPoint?: [number, number][] | null;
  startBinding?: any;
  endBinding?: any;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
}

const elements: ExcalidrawElement[] = [];

function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}

function addRectangle(
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  bgColor: string = '#e8ebf5',
  strokeColor: string = '#1e1e24',
  dashed: boolean = false
): string {
  const rectId = generateId();
  const seed = Math.floor(Math.random() * 1000000);
  
  elements.push({
    id: rectId,
    type: 'rectangle',
    x,
    y,
    width,
    height,
    angle: 0,
    strokeColor,
    backgroundColor: bgColor,
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: dashed ? 'dashed' : 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: { type: 3 },
    seed,
    version: 1,
    versionNonce: seed + 1,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
  });

  // Split label into lines for better centering
  const lines = label.split('\n');
  const fontSize = 16;
  const lineHeight = fontSize * 1.25;
  const totalTextHeight = lines.length * lineHeight;
  
  const textId = generateId();
  elements.push({
    id: textId,
    type: 'text',
    x: x + 10,
    y: y + (height - totalTextHeight) / 2,
    width: width - 20,
    height: totalTextHeight,
    angle: 0,
    strokeColor: strokeColor === '#ffffff' ? '#ffffff' : '#1e1e24',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed,
    version: 1,
    versionNonce: seed + 2,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    text: label,
    fontSize,
    fontFamily: 1, // Hand-drawn/standard font style in Excalidraw
    textAlign: 'center',
    verticalAlign: 'middle',
  });

  return rectId;
}

function addArrow(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  strokeColor: string = '#1e1e24'
) {
  const arrowId = generateId();
  const seed = Math.floor(Math.random() * 1000000);
  
  elements.push({
    id: arrowId,
    type: 'arrow',
    x: startX,
    y: startY,
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY),
    angle: 0,
    strokeColor,
    backgroundColor: 'transparent',
    fillStyle: 'hachure',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: { type: 2 },
    seed,
    version: 1,
    versionNonce: seed + 3,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    points: [
      [0, 0],
      [endX - startX, endY - startY],
    ],
    endArrowhead: 'arrow',
  });
}

// Layout Configuration: Step-by-Step Flow (Bigger Gaps, No PrimaryLLM)
const flowX = 400; // X position for the main sequential path
const boxW = 280;
const boxH = 80;
const verticalGap = 180; // Distance between step starts

// Step 1: User Request Input
const y1 = 100;
addRectangle(flowX, y1, boxW, boxH, 'STEP 1: USER REQUEST INPUT\nIncoming query message', '#e2e8f0');

// Step 2: PII Scanner
const y2 = y1 + verticalGap;
addRectangle(flowX, y2, boxW, boxH, 'STEP 2: PII SCANNER\nFilters out emails, phones, SSNs', '#fed7aa');
addArrow(flowX + boxW / 2, y1 + boxH, flowX + boxW / 2, y2);

// Step 3: Input Guardrails
const y3 = y2 + verticalGap;
addRectangle(flowX, y3, boxW, boxH, 'STEP 3: INPUT GUARDRAILS\nChecks brokerage / MockBroker refs', '#fecaca');
addArrow(flowX + boxW / 2, y2 + boxH, flowX + boxW / 2, y3);

// Early Block Branch (To the left of Step 3)
const earlyY = y3;
const earlyX = 50;
addRectangle(earlyX, earlyY, 250, boxH, 'EARLY BLOCK\nServes GUARDRAIL_RESPONSE', '#f87171', '#ffffff');
addArrow(flowX, y3 + boxH / 2, earlyX + 250, earlyY + boxH / 2);

// Step 4: Locale Selection
const y4 = y3 + verticalGap;
addRectangle(flowX, y4, boxW, boxH, 'STEP 4: LOCALE SELECTION\nMaps to en.system.md / es.system.md', '#93c5fd');
addArrow(flowX + boxW / 2, y3 + boxH, flowX + boxW / 2, y4);

// Step 5: Core LLM Processing
const y5 = y4 + verticalGap;
addRectangle(flowX, y5, boxW, boxH, 'STEP 5: CORE LLM CASCADE\nProcesses via Claude/Anthropic', '#c084fc', '#ffffff');
addArrow(flowX + boxW / 2, y4 + boxH, flowX + boxW / 2, y5);

// Step 6: Output Scanner
const y6 = y5 + verticalGap;
addRectangle(flowX, y6, boxW, boxH, 'STEP 6: OUTPUT SCANNER\nChecks compliance violations', '#a7f3d0');
addArrow(flowX + boxW / 2, y5 + boxH, flowX + boxW / 2, y6);

// Step 7: Proactive Scrubbing
const y7 = y6 + verticalGap;
addRectangle(flowX, y7, boxW, boxH, 'STEP 7: PROACTIVE SCRUBBING\nReplaces "guaranteed" / "will go up"', '#d1fae5');
addArrow(flowX + boxW / 2, y6 + boxH, flowX + boxW / 2, y7);

// Step 8: Final Delivery
const y8 = y7 + verticalGap;
addRectangle(flowX, y8, boxW, boxH, 'STEP 8: COMPLIANT OUTPUT\nDelivers sanitized text / fallback', '#34d399', '#ffffff');
addArrow(flowX + boxW / 2, y7 + boxH, flowX + boxW / 2, y8);

// Connect Early Block to Final Delivery
addArrow(earlyX + 125, earlyY + boxH, earlyX + 125, y8 + boxH / 2);
addArrow(earlyX + 125, y8 + boxH / 2, flowX, y8 + boxH / 2);

// Side Channels
// Redis Semantic Cache (Right Column)
const cacheX = 780;
const cacheY = y2 + 80;
addRectangle(cacheX, cacheY, 260, boxH, 'REDIS SEMANTIC CACHE\nChecks for identical cached Q&As', '#cbd5e1', '#1e1e24', true);
// Arrow from step 1 input to cache
addArrow(flowX + boxW, y1 + boxH / 2, cacheX + 130, cacheY);
// Bypass arrow from cache to final output
addArrow(cacheX + 130, cacheY + boxH, flowX + boxW, y8 + boxH / 2);

// Immutable Audit Queue & Logger (Bottom Left)
const auditX = 50;
const auditY = y8 + 120;
addRectangle(auditX, auditY, 250, boxH, 'IMMUTABLE AUDIT QUEUE\nAsynchronously logs to MongoDB', '#cbd5e1', '#1e1e24', true);
addArrow(flowX + boxW / 2, y8 + boxH, auditX + 125, auditY);

const excalidrawScene = {
  type: 'excalidraw',
  version: 2,
  source: 'https://excalidraw.com',
  elements,
  appState: {
    gridSize: null,
    viewBackgroundColor: '#fafafa',
  },
  files: {},
};

const outputPath = path.resolve('/media/tims/Other/Slay The Bear', 'slay_the_bear_infra.excalidraw');
fs.writeFileSync(outputPath, JSON.stringify(excalidrawScene, null, 2), 'utf-8');
console.log(`Excalidraw board written successfully to: ${outputPath}`);
