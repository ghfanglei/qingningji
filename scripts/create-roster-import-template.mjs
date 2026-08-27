import fs from "node:fs/promises";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const outputDir = "apps/web-admin/public/templates";
const previewDir = ".artifacts/roster-template-preview";
await fs.mkdir(outputDir, { recursive: true });
await fs.mkdir(previewDir, { recursive: true });

const workbook = Workbook.create();
const roster = workbook.worksheets.add("成员名册");
const guide = workbook.worksheets.add("填写说明");

roster.showGridLines = false;
roster.getRange("A1:C1").values = [["姓名", "成员编号", "群组"]];
roster.getRange("A1:C1").format = {
  fill: "#175238",
  font: { bold: true, color: "#FFFFFF", size: 12 },
  horizontalAlignment: "center",
  verticalAlignment: "center",
  borders: { preset: "outside", style: "thin", color: "#175238" },
};
roster.getRange("A1:C1").format.rowHeight = 28;
roster.getRange("A:A").format.columnWidth = 18;
roster.getRange("B:B").format.columnWidth = 22;
roster.getRange("C:C").format.columnWidth = 32;
roster.freezePanes.freezeRows(1);

guide.showGridLines = false;
guide.mergeCells("A1:D1");
guide.getRange("A1").values = [["青柠集 · 成员名册导入说明"]];
guide.getRange("A1:D1").format = {
  fill: "#175238",
  font: { bold: true, color: "#FFFFFF", size: 16 },
  horizontalAlignment: "left",
  verticalAlignment: "center",
};
guide.getRange("A1:D1").format.rowHeight = 34;
guide.getRange("A3:D3").merge();
guide.getRange("A3").values = [["请在「成员名册」工作表中填写后保存；每一行对应一名成员，群组关系随导入自动建立。"]];
guide.getRange("A3:D3").format = {
  fill: "#F0F6EC",
  font: { color: "#315B41", size: 11 },
  wrapText: true,
  verticalAlignment: "center",
};
guide.getRange("A3:D3").format.rowHeight = 28;
guide.getRange("A5:D9").values = [
  ["填写规则", "说明", "", ""],
  ["必填字段", "姓名、成员编号均为必填；群组可按需要填写。", "", ""],
  ["一人一行", "请勿合并单元格，也不要在表头前插入其他内容。", "", ""],
  ["群组填写", "多个群组用中文分号「；」分隔，例如：秋季成员；项目小组 A。", "", ""],
  ["导入前检查", "系统会提示空值、重复成员编号，并只更新当前管理员的成员与群组。", "", ""],
];
guide.getRange("A5:D5").format = {
  fill: "#9EDB23",
  font: { bold: true, color: "#175238" },
  horizontalAlignment: "left",
};
guide.getRange("A5:D9").format = {
  borders: { preset: "outside", style: "thin", color: "#D7E7CB" },
  verticalAlignment: "center",
  wrapText: true,
};
guide.getRange("A6:D9").format.rowHeight = 48;
guide.getRange("A:A").format.columnWidth = 18;
guide.getRange("B:D").format.columnWidth = 26;

const inspect = await workbook.inspect({
  kind: "table",
  range: "填写说明!A1:D9",
  include: "values,formulas",
  tableMaxRows: 12,
  tableMaxCols: 5,
});
console.log(inspect.ndjson);

for (const sheetName of ["成员名册", "填写说明"]) {
  const image = await workbook.render({ sheetName, autoCrop: "all", scale: 1.5, format: "png" });
  await fs.writeFile(`${previewDir}/${sheetName}.png`, new Uint8Array(await image.arrayBuffer()));
}

const file = await SpreadsheetFile.exportXlsx(workbook);
await file.save(`${outputDir}/青柠集成员名册导入模板.xlsx`);
