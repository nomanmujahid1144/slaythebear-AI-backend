import fs from 'fs';
import path from 'path';

interface TldrawRecord {
  id: string;
  typeName: string;
  type?: string;
  x?: number;
  y?: number;
  rotation?: number;
  index?: string;
  parentId?: string;
  isLocked?: boolean;
  opacity?: number;
  props?: any;
  meta?: any;
  name?: string;
}

const records: TldrawRecord[] = [];

// Base page record
records.push({
  id: 'page:page',
  typeName: 'page',
  name: 'Slay The Bear Compliance Infra',
  index: 'a1',
});

function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}

function addGeoShape(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  color: string = 'black',
  fill: string = 'semi',
  dash: string = 'solid',
  geo: string = 'rectangle'
): string {
  const shapeId = `shape:${generateId()}`;
  records.push({
    id: shapeId,
    typeName: 'shape',
    type: 'geo',
    x,
    y,
    rotation: 0,
    index: `a${records.length + 1}`,
    parentId: 'page:page',
    isLocked: false,
    opacity: 1,
    props: {
      w,
      h,
      geo,
      color,
      labelColor: 'black',
      fill,
      dash,
      size: 'm',
      font: 'draw',
      align: 'middle',
      verticalAlign: 'middle',
      text,
    },
    meta: {},
  });
  return shapeId;
}

function addArrow(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  color: string = 'black'
) {
  const shapeId = `shape:${generateId()}`;
  const dx = endX - startX;
  const dy = endY - startY;
  
  records.push({
    id: shapeId,
    typeName: 'shape',
    type: 'arrow',
    x: startX,
    y: startY,
    rotation: 0,
    index: `a${records.length + 1}`,
    parentId: 'page:page',
    isLocked: false,
    opacity: 1,
    props: {
      color,
      dash: 'solid',
      size: 'm',
      fill: 'none',
      start: { x: 0, y: 0 },
      end: { x: dx, y: dy },
      arrowheadStart: 'none',
      arrowheadEnd: 'arrow',
      text: '',
    },
    meta: {},
  });
}

// Layout Configuration: Step-by-Step Flow (Bigger Gaps, No PrimaryLLM)
const flowX = 400; // X position for the main sequential path
const boxW = 300;
const boxH = 90;
const verticalGap = 200; // Large spacing between step starts

// Step 1: User Request Input
const y1 = 100;
addGeoShape(flowX, y1, boxW, boxH, 'STEP 1: USER REQUEST\nIncoming query message', 'grey', 'semi');

// Step 2: PII Scanner
const y2 = y1 + verticalGap;
addGeoShape(flowX, y2, boxW, boxH, 'STEP 2: PII SCANNER\nFilters out emails, phones, SSNs', 'orange', 'semi');
addArrow(flowX + boxW / 2, y1 + boxH, flowX + boxW / 2, y2);

// Step 3: Input Guardrails
const y3 = y2 + verticalGap;
addGeoShape(flowX, y3, boxW, boxH, 'STEP 3: INPUT GUARDRAILS\nChecks brokerage / MockBroker refs', 'red', 'semi');
addArrow(flowX + boxW / 2, y2 + boxH, flowX + boxW / 2, y3);

// Early Block Branch (To the left of Step 3)
const earlyY = y3;
const earlyX = 50;
addGeoShape(earlyX, earlyY, 260, boxH, 'EARLY BLOCK\nServes GUARDRAIL_RESPONSE', 'red', 'solid');
addArrow(flowX, y3 + boxH / 2, earlyX + 260, earlyY + boxH / 2);

// Step 4: Locale Selection
const y4 = y3 + verticalGap;
addGeoShape(flowX, y4, boxW, boxH, 'STEP 4: LOCALE SELECTION\nMaps to en.system.md / es.system.md', 'blue', 'semi');
addArrow(flowX + boxW / 2, y3 + boxH, flowX + boxW / 2, y4);

// Step 5: Core LLM Processing
const y5 = y4 + verticalGap;
addGeoShape(flowX, y5, boxW, boxH, 'STEP 5: CORE LLM CASCADE\nProcesses via Claude/Anthropic', 'violet', 'semi');
addArrow(flowX + boxW / 2, y4 + boxH, flowX + boxW / 2, y5);

// Step 6: Output Scanner
const y6 = y5 + verticalGap;
addGeoShape(flowX, y6, boxW, boxH, 'STEP 6: OUTPUT SCANNER\nChecks compliance violations', 'green', 'semi');
addArrow(flowX + boxW / 2, y5 + boxH, flowX + boxW / 2, y6);

// Step 7: Proactive Scrubbing
const y7 = y6 + verticalGap;
addGeoShape(flowX, y7, boxW, boxH, 'STEP 7: PROACTIVE SCRUBBING\nReplaces "guaranteed" / "will go up"', 'green', 'semi');
addArrow(flowX + boxW / 2, y6 + boxH, flowX + boxW / 2, y7);

// Step 8: Final Delivery
const y8 = y7 + verticalGap;
addGeoShape(flowX, y8, boxW, boxH, 'STEP 8: COMPLIANT OUTPUT\nDelivers sanitized text / fallback', 'green', 'solid');
addArrow(flowX + boxW / 2, y7 + boxH, flowX + boxW / 2, y8);

// Connect Early Block to Final Delivery
addArrow(earlyX + 130, earlyY + boxH, earlyX + 130, y8 + boxH / 2);
addArrow(earlyX + 130, y8 + boxH / 2, flowX, y8 + boxH / 2);

// Side Channels
// Redis Semantic Cache (Right Column)
const cacheX = 780;
const cacheY = y2 + 80;
addGeoShape(cacheX, cacheY, 280, boxH, 'REDIS SEMANTIC CACHE\nChecks for identical cached Q&As', 'grey', 'semi', 'dashed');
// Arrow from step 1 input to cache
addArrow(flowX + boxW, y1 + boxH / 2, cacheX + 140, cacheY);
// Bypass arrow from cache to final output
addArrow(cacheX + 140, cacheY + boxH, flowX + boxW, y8 + boxH / 2);

// Immutable Audit Queue & Logger (Bottom Left)
const auditX = 50;
const auditY = y8 + 140;
addGeoShape(auditX, auditY, 260, boxH, 'IMMUTABLE AUDIT QUEUE\nAsynchronously logs to MongoDB', 'grey', 'semi', 'dashed');
addArrow(flowX + boxW / 2, y8 + boxH, auditX + 130, auditY);

const tldrawScene = {
  tldrawFileFormatVersion: 1,
  schema: {
    schemaVersion: 2,
    sequences: {
      'com.tldraw.store': 4,
      'com.tldraw.asset': 1,
      'com.tldraw.camera': 1,
      'com.tldraw.document': 2,
      'com.tldraw.instance': 25,
      'com.tldraw.instance_page_state': 5,
      'com.tldraw.page': 1,
      'com.tldraw.instance_presence': 5,
      'com.tldraw.pointer': 1,
      'com.tldraw.shape': 4,
      'com.tldraw.bookmark': 2,
      'com.tldraw.image': 4,
      'com.tldraw.video': 2,
    },
  },
  records,
};

const outputPath = path.resolve('/media/tims/Other/Slay The Bear', 'slay_the_bear_infra.tldr');
fs.writeFileSync(outputPath, JSON.stringify(tldrawScene, null, 2), 'utf-8');
console.log(`tldraw board written successfully to: ${outputPath}`);
