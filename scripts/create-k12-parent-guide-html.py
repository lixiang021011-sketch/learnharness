"""Render the Chinese K12 parent guide from Markdown to PDF with Chrome."""

from __future__ import annotations

import argparse
import html
import re
import subprocess
import tempfile
import urllib.parse
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT / "docs" / "k12-parent-guide.zh-CN.md"
DEFAULT_OUTPUT = ROOT / "output" / "pdf" / "LearnHarness-K12-Parent-Guide-zh-CN.pdf"
DEFAULT_CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


CSS = """
@page {
  size: A4;
  margin: 16mm 16mm 18mm;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  color: #17211b;
  background: #f7f4ec;
  font-family: "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
  font-size: 10.5pt;
  line-height: 1.72;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
a { color: #315c45; text-decoration: none; border-bottom: 1px solid #9fb2a5; }
code { color: #315c45; background: #e8eee9; padding: 1px 4px; border-radius: 4px; }
.cover {
  min-height: 262mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  page-break-after: always;
  padding: 12mm 10mm 6mm;
  background:
    radial-gradient(circle at 88% 8%, rgba(215,149,48,.18), transparent 24%),
    radial-gradient(circle at 4% 92%, rgba(49,92,69,.16), transparent 28%),
    #f7f4ec;
}
.kicker { color: #315c45; letter-spacing: .16em; font-weight: 800; font-size: 9pt; }
h1.cover-title { font-size: 32pt; line-height: 1.22; margin: 7mm 0 4mm; letter-spacing: -.02em; }
.cover-sub { color: #5d685f; font-size: 14pt; line-height: 1.6; max-width: 132mm; margin: 0; }
.cover-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; margin: 14mm 0; }
.cover-step { background: #fffdf8; border: 1px solid #d5d9d2; border-radius: 5mm; padding: 5mm 4mm; min-height: 31mm; }
.cover-step b { display: inline-grid; place-items: center; width: 8mm; height: 8mm; border-radius: 50%; background: #315c45; color: white; font-size: 9pt; }
.cover-step span { display: block; margin-top: 4mm; font-weight: 700; line-height: 1.5; }
.cover-meta { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #d5d9d2; border-radius: 4mm; overflow: hidden; background: #fffdf8; }
.cover-meta div { padding: 4mm 4.5mm; border-right: 1px solid #d5d9d2; }
.cover-meta div:last-child { border-right: 0; }
.cover-meta small { display: block; color: #6c756e; font-size: 8pt; margin-bottom: 1mm; }
.note { background: #f7e8c8; border-left: 4px solid #d79530; padding: 4mm 5mm; border-radius: 0 3mm 3mm 0; margin: 5mm 0; }
.flow { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; margin: 6mm 0 3mm; }
.flow > div { position: relative; background: #fffdf8; border: 1px solid #d5d9d2; border-radius: 4mm; padding: 4mm 3mm; text-align: center; font-size: 9pt; font-weight: 700; line-height: 1.45; }
.flow > div:not(:last-child)::after { content: "→"; position: absolute; right: -4.2mm; top: 50%; transform: translateY(-50%); color: #315c45; font-size: 13pt; z-index: 2; }
.caption { color: #6c756e; text-align: center; font-size: 8pt; margin: 1mm 0 7mm; }
.section { margin-top: 7mm; }
.section.page-break { page-break-before: always; }
.section-head { display: flex; align-items: center; gap: 3.5mm; border-top: 2px solid #315c45; padding-top: 4mm; margin-bottom: 5mm; page-break-after: avoid; }
.section-number { display: grid; place-items: center; min-width: 11mm; height: 11mm; border-radius: 3mm; background: #315c45; color: white; font-weight: 800; font-size: 9pt; }
h2 { margin: 0; color: #315c45; font-size: 18pt; line-height: 1.35; }
h3 { color: #17211b; font-size: 12pt; margin: 6mm 0 2.5mm; page-break-after: avoid; }
p { margin: 0 0 3.5mm; orphans: 3; widows: 3; break-inside: avoid; }
ul, ol { margin: 2mm 0 4mm; padding-left: 7mm; break-inside: avoid; }
li { margin: 0 0 2mm; padding-left: 1mm; break-inside: avoid; }
li::marker { color: #315c45; font-weight: 800; }
table { width: 100%; border-collapse: collapse; margin: 3mm 0 6mm; page-break-inside: avoid; break-inside: avoid; }
th, td { border: 1px solid #d5d9d2; padding: 2.8mm 3.5mm; vertical-align: top; }
th { background: #dde9df; color: #17211b; text-align: left; }
td { background: #fffdf8; }
.ui-mock { border: 1px solid #cfd6cf; border-radius: 4mm; overflow: hidden; background: #fffdf8; margin: 5mm 0 2mm; page-break-inside: avoid; box-shadow: 0 5px 18px rgba(23,33,27,.07); }
.ui-bar { display: flex; gap: 2mm; align-items: center; background: #263129; color: #f7f4ec; padding: 2.6mm 4mm; font-size: 8pt; }
.ui-dot { width: 2mm; height: 2mm; border-radius: 50%; background: #d79530; }
.ui-body { display: grid; grid-template-columns: 45mm 1fr; min-height: 34mm; }
.ui-nav { background: #eef1eb; padding: 4mm; border-right: 1px solid #d5d9d2; font-size: 8.5pt; }
.ui-nav div { padding: 1.6mm 2mm; border-radius: 2mm; margin-bottom: 1mm; }
.ui-nav .active { background: #315c45; color: white; font-weight: 700; }
.ui-main { padding: 5mm; }
.ui-title { font-size: 13pt; font-weight: 800; margin-bottom: 2mm; }
.ui-copy { color: #667069; font-size: 8.5pt; }
.ui-row { display: flex; align-items: center; justify-content: space-between; gap: 3mm; border: 1px solid #d5d9d2; border-radius: 2.5mm; padding: 2.5mm 3mm; margin-top: 2.5mm; font-size: 9pt; }
.tag { background: #dde9df; color: #315c45; border-radius: 99px; padding: .8mm 2.2mm; font-weight: 700; font-size: 8pt; }
.slots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; margin: 4mm 0 2mm; page-break-inside: avoid; }
.slot { background: #fffdf8; border: 1px solid #d5d9d2; border-top: 5px solid #315c45; border-radius: 3mm; padding: 3.5mm; }
.slot strong { display: block; font-size: 11pt; }
.slot span { display: block; color: #315c45; font-weight: 700; margin-top: 1.5mm; }
.slot small { display: block; color: #6c756e; margin-top: 2mm; line-height: 1.5; }
.ending { margin-top: 8mm; padding: 5mm; border-radius: 4mm; background: #315c45; color: white; page-break-inside: avoid; }
.ending strong { display: block; font-size: 13pt; margin-bottom: 2mm; }
.footer-note { position: fixed; left: 16mm; right: 16mm; bottom: 7mm; border-top: 1px solid #d5d9d2; padding-top: 2mm; color: #7a837c; font-size: 7.5pt; }
.avoid-break { page-break-inside: avoid; }
"""


def inline_markup(value: str) -> str:
    text = html.escape(value)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(
        r"(https://[^\s<]+)",
        lambda match: f'<a href="{match.group(1)}">{match.group(1)}</a>',
        text,
    )
    return text


def cover() -> str:
    steps = [
        ("1", "下载安装<br>Windows 应用"),
        ("2", "连接模型<br>DeepSeek"),
        ("3", "建立档案<br>家长 PIN"),
        ("4", "开始学习<br>孩子作答"),
    ]
    cards = "".join(
        f'<div class="cover-step"><b>{number}</b><span>{label}</span></div>'
        for number, label in steps
    )
    return f"""
<section class="cover">
  <div>
    <div class="kicker">LEARNHARNESS · K12</div>
    <h1 class="cover-title">家长使用指南</h1>
    <p class="cover-sub">从安装到第一节课，一步一步完成配置</p>
    <div class="cover-grid">{cards}</div>
    <div class="note"><strong>第一次使用：</strong>按第一至第七步完成安装、DeepSeek 配置和 K12 设置。以后每次上课，只需由家长解锁 K12 管理并点击“开始今天的课程”。</div>
  </div>
  <div>
    <div class="cover-meta">
      <div><small>适用版本</small>LearnHarness 0.8.1 K12</div>
      <div><small>适用系统</small>Windows 10 / 11 · 64 位</div>
      <div><small>英语教材</small>已内置，无需另下 ZIP</div>
    </div>
    <p class="ui-copy" style="margin-top:5mm">本应用是受成人监督的学习原型，不代替家长判断，也不承诺独立儿童使用安全。</p>
  </div>
</section>
"""


def provider_mock() -> str:
    return """
<div class="ui-mock">
  <div class="ui-bar"><span class="ui-dot"></span> LearnHarness · Settings</div>
  <div class="ui-body">
    <div class="ui-nav">
      <div class="active">Providers</div><div>Agent</div><div>K12 教学</div><div>General</div>
    </div>
    <div class="ui-main">
      <div class="ui-title">DeepSeek</div>
      <div class="ui-copy">使用你自己的 DeepSeek API Key。这里仅展示界面位置示意，不会显示真实 Key。</div>
      <div class="ui-row"><span>API Key</span><span class="tag">已粘贴 · 仅显示末四位</span></div>
      <div class="ui-row"><span>连接状态</span><span class="tag">验证成功后继续</span></div>
    </div>
  </div>
</div>
<div class="caption">界面示意：Providers → DeepSeek → 粘贴并保存 API Key</div>
"""


def slots_mock() -> str:
    return """
<div class="slots">
  <div class="slot"><strong>Strong</strong><span>DeepSeek V4.1 Flash</span><small>Prober 和主要老师</small></div>
  <div class="slot"><strong>Cheap</strong><span>DeepSeek V4.1 Flash</span><small>Research、提取和评估</small></div>
  <div class="slot"><strong>Vision</strong><span>DeepSeek V4.1 Flash</span><small>图片和 PDF 任务</small></div>
</div>
<div class="caption">三个槽位都选择 DeepSeek V4.1 Flash</div>
"""


def k12_mock() -> str:
    return """
<div class="ui-mock">
  <div class="ui-bar"><span class="ui-dot"></span> LearnHarness · K12 教学</div>
  <div class="ui-body">
    <div class="ui-nav">
      <div class="active">学习者档案</div><div>英语分项起点</div><div>开始今天的课程</div><div>任务历史</div>
    </div>
    <div class="ui-main">
      <div class="ui-title">开始今天的课程</div>
      <div class="ui-copy">今天想学什么？可以填写主题，也可以留空让老师决定。</div>
      <div class="ui-row"><span>例如：动物、过去时</span><span class="tag">开始今天的课程</span></div>
      <div class="ui-row"><span>结束课程</span><span class="tag">生成课堂小结</span></div>
    </div>
  </div>
</div>
<div class="caption">界面示意：家长解锁、选择孩子、可选主题、开始课程；孩子可以随时结束</div>
"""


def render_markdown(path: Path) -> str:
    lines = path.read_text(encoding="utf-8").splitlines()
    output: list[str] = []
    paragraph: list[str] = []
    list_kind: str | None = None
    list_items: list[str] = []
    table_rows: list[list[str]] = []
    section_number = 0
    section_open = False
    chinese_steps = {"一": "01", "二": "02", "三": "03", "四": "04", "五": "05", "六": "06", "七": "07", "八": "08", "九": "09"}

    def flush_paragraph() -> None:
        nonlocal paragraph
        if paragraph:
            output.append(f"<p>{inline_markup(''.join(item.strip() for item in paragraph))}</p>")
            paragraph = []

    def flush_list() -> None:
        nonlocal list_kind, list_items
        if list_kind:
            items = "".join(f"<li>{inline_markup(item)}</li>" for item in list_items)
            output.append(f"<{list_kind}>{items}</{list_kind}>")
        list_kind = None
        list_items = []

    def flush_table() -> None:
        nonlocal table_rows
        if not table_rows:
            return
        header = table_rows[0]
        body = table_rows[1:]
        output.append("<table><thead><tr>" + "".join(f"<th>{inline_markup(cell)}</th>" for cell in header) + "</tr></thead><tbody>")
        for row in body:
            output.append("<tr>" + "".join(f"<td>{inline_markup(cell)}</td>" for cell in row) + "</tr>")
        output.append("</tbody></table>")
        table_rows = []

    for raw in lines:
        line = raw.rstrip()
        if line.startswith("|"):
            flush_paragraph()
            flush_list()
            cells = [cell.strip() for cell in line.strip("|").split("|")]
            if all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells):
                continue
            table_rows.append(cells)
            continue
        flush_table()

        if not line.strip():
            flush_paragraph()
            flush_list()
            continue
        if line.startswith("# "):
            continue
        if line.startswith("## "):
            flush_paragraph()
            flush_list()
            title = line[3:].strip()
            if section_open:
                output.append("</section>")
            section_open = True
            step_match = re.match(r"^第([一二三四五六七八九])步", title)
            if step_match:
                section_number += 1
                badge = chinese_steps[step_match.group(1)]
            elif title == "开始前准备":
                badge = "准备"
            else:
                badge = "提示"
            page_break = title.startswith(("第五步", "第七步", "第八步", "常见问题")) or title == "结束前检查"
            output.append(f'<section class="section{" page-break" if page_break else ""}">')
            output.append(
                f'<div class="section-head"><span class="section-number">{badge}</span>'
                f"<h2>{inline_markup(title)}</h2></div>"
            )
            if "第三步" in title:
                output.append(provider_mock())
            elif "第四步" in title:
                output.append(slots_mock())
            elif "第七步" in title:
                output.append(k12_mock())
            continue
        if line.startswith("### "):
            flush_paragraph()
            flush_list()
            output.append(f"<h3>{inline_markup(line[4:].strip())}</h3>")
            continue
        bullet = re.match(r"^[-*]\s+(.+)$", line)
        numbered = re.match(r"^\d+\.\s+(.+)$", line)
        if bullet or numbered:
            flush_paragraph()
            kind = "ul" if bullet else "ol"
            if list_kind and list_kind != kind:
                flush_list()
            list_kind = kind
            list_items.append((bullet or numbered).group(1))
            continue
        paragraph.append(line)

    flush_paragraph()
    flush_list()
    flush_table()
    if section_open:
        output.append("</section>")
    return "\n".join(output)


def build_html(source: Path, destination: Path) -> None:
    body = cover() + render_markdown(source)
    document = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>LearnHarness K12 家长使用指南</title>
  <style>{CSS}</style>
</head>
<body>
{body}
<div class="footer-note">LearnHarness K12 · 家长使用指南 · 0.8.1 · 界面文字以安装版本为准</div>
</body>
</html>
"""
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(document, encoding="utf-8")


def print_pdf(chrome: Path, html_file: Path, output: Path) -> None:
    if not chrome.exists():
        raise FileNotFoundError(f"Chrome not found: {chrome}")
    output.parent.mkdir(parents=True, exist_ok=True)
    url = "file:///" + urllib.parse.quote(html_file.resolve().as_posix())
    subprocess.run(
        [
            str(chrome),
            "--headless=new",
            "--disable-gpu",
            "--no-pdf-header-footer",
            "--run-all-compositor-stages-before-draw",
            "--virtual-time-budget=5000",
            f"--print-to-pdf={output.resolve()}",
            url,
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=90,
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--chrome", type=Path, default=DEFAULT_CHROME)
    args = parser.parse_args()
    temp_root = ROOT / "tmp" / "pdfs"
    temp_root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=temp_root, prefix="k12-guide-html-") as directory:
        html_file = Path(directory) / "guide.html"
        build_html(args.source, html_file)
        print_pdf(args.chrome, html_file, args.output)
    print(args.output)


if __name__ == "__main__":
    main()
