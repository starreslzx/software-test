"""从同目录的变异体状态 Excel 生成 PPT 中的三张累计自动杀死率折线图。

依赖：Python 3.10+、matplotlib（python -m pip install matplotlib）。
运行：python 生成PPT折线图.py
可选：--workbook 指定 Excel 文件，--output-dir 指定图片目录。
"""

from argparse import ArgumentParser
from itertools import accumulate
from pathlib import Path
from posixpath import join, normpath
from typing import NamedTuple
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.ticker import PercentFormatter


ROOT = Path(__file__).resolve().parent
ROUNDS = tuple(range(1, 11))
KEY_ROUNDS = (1, 3, 5, 10)
SAMPLE_IDS = tuple(f"M{i:03}" for i in range(1, 101))
# LLMutantKiller，表 2：Claude Sonnet 4.6，不提供已有测试。
# https://doi.org/10.1145/3832098
PAPER_NEW_KILLS = (511, 128, 60, 45, 20, 17, 12, 7, 5, 6)
PAPER_SAMPLE_COUNT = 915
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL_ID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


class Comparison(NamedTuple):
    filename: str
    title: str
    c_label: str
    other_label: str
    other_key: str
    other_color: str
    gap_label: str


COMPARISONS = (
    Comparison("01_C组与原论文", "C 组与原论文的逐轮结果", "C 组 · deepseek-flash",
               "原论文 · Claude Sonnet 4.6", "论文", "#11766F", "原论文 − C"),
    Comparison("02_BC组对照", "B/C 对照结果", "C 组 · 完整文件",
               "B 组 · 局部源码", "B组", "#11766F", "C − B"),
    Comparison("03_CD组对照", "C/D 对照结果", "C 组 · 详细反馈",
               "D 组 · 简单反馈", "D组", "#A34C30", "C − D"),
)


def excel_column(index):
    """把从 1 开始的列号变为 Excel 列名。"""
    letters = []
    while index:
        index, remainder = divmod(index - 1, 26)
        letters.append(chr(ord("A") + remainder))
    return "".join(reversed(letters))


def read_kill_counts(path):
    """读取 A1:CW11，每轮数 0。工作簿底部说明文字不参与计算。"""
    with ZipFile(path) as xlsx:
        workbook = ET.fromstring(xlsx.read("xl/workbook.xml"))
        relationships = ET.fromstring(xlsx.read("xl/_rels/workbook.xml.rels"))
        targets = {rel.get("Id"): rel.get("Target") for rel in relationships}
        shared = []
        if "xl/sharedStrings.xml" in xlsx.namelist():
            strings = ET.fromstring(xlsx.read("xl/sharedStrings.xml"))
            shared = ["".join(el.itertext()) for el in strings]

        result = {}
        for sheet in workbook.findall("x:sheets/x:sheet", NS):
            name = sheet.get("name")
            if name not in {"B组", "C组", "D组", "E组"}:
                continue
            target = targets[sheet.get(REL_ID)]
            path_in_zip = target.lstrip("/") if target.startswith("/") else normpath(join("xl", target))
            root = ET.fromstring(xlsx.read(path_in_zip))
            cells = {cell.get("r"): cell for cell in root.findall(".//x:sheetData/x:row/x:c", NS)}

            def value(address):
                cell = cells.get(address)
                if cell is None:
                    raise ValueError(f"{name} 的 {address} 为空")
                kind = cell.get("t")
                if kind == "inlineStr":
                    return "".join(cell.find("x:is", NS).itertext())
                raw = cell.findtext("x:v", namespaces=NS)
                return shared[int(raw)] if kind == "s" else raw

            columns = [excel_column(i) for i in range(2, 102)]
            if tuple(value(f"{col}1") for col in columns) != SAMPLE_IDS:
                raise ValueError(f"{name} 的列头应按 M001 到 M100 排列")
            previous = ["1"] * len(SAMPLE_IDS)
            totals = []
            for round_no in ROUNDS:
                row = round_no + 1
                if float(value(f"A{row}")) != round_no:
                    raise ValueError(f"{name} 第 {row} 行的轮次不正确")
                states = [value(f"{col}{row}") for col in columns]
                if any(state not in {"0", "1"} for state in states):
                    raise ValueError(f"{name} 第 {round_no} 轮发现非 0/1 状态")
                if any(old == "0" and new == "1" for old, new in zip(previous, states)):
                    raise ValueError(f"{name} 第 {round_no} 轮发现已杀死的变异体恢复为存活")
                totals.append(states.count("0"))
                previous = states
            result[name] = totals
    if set(result) != {"B组", "C组", "D组", "E组"}:
        raise ValueError("Excel 中应有 B组、C组、D组、E组 四个工作表")
    return result


def configure_fonts():
    available = {font.name for font in font_manager.fontManager.ttflist}
    preferred = ["Microsoft YaHei", "Noto Sans CJK SC", "SimHei", "PingFang SC"]
    plt.rcParams["font.family"] = [font for font in preferred if font in available] or ["DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False


def draw_comparison(config, rates, output_dir):
    c_values = rates["C组"]
    other_values = rates[config.other_key]
    navy = "#515D92"
    ink = "#33435B"
    figure, (ax, table_ax) = plt.subplots(
        1, 2, figsize=(13.5, 6.3), gridspec_kw={"width_ratios": (2.35, 1)}
    )
    figure.subplots_adjust(left=0.09, right=0.96, top=0.78, bottom=0.14, wspace=0.22)
    figure.suptitle(config.title, y=0.94, fontsize=23, color=navy)
    for values, label, color, marker in (
        (c_values, config.c_label, navy, "o"),
        (other_values, config.other_label, config.other_color, "D"),
    ):
        ax.plot(ROUNDS, values, label=label, color=color, linewidth=2.6, marker=marker, markersize=5)
    ax.set(xticks=ROUNDS, xlim=(0.8, 10.2), ylim=(0, 100), yticks=[0, 25, 50, 75, 100])
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=100, decimals=0))
    ax.set_xlabel("尝试轮次", color=ink)
    ax.set_ylabel("累计自动杀死率", color=ink)
    ax.tick_params(length=0, colors=ink)
    ax.grid(axis="y", color="#DCE2EF", linewidth=0.8)
    ax.set_axisbelow(True)
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.legend(loc="lower left", bbox_to_anchor=(0, 1.02), frameon=False, ncol=2)

    table_ax.axis("off")
    table_ax.set_title("关键轮次｜差距单位为百分点", loc="left", color=ink, fontsize=13)
    table_rows = []
    for turn in KEY_ROUNDS:
        c_rate, other_rate = c_values[turn - 1], other_values[turn - 1]
        if config.other_key == "论文":
            row = (f"{turn}", f"{c_rate:.0f}%", f"{other_rate:.1f}%", f"{other_rate - c_rate:.1f}")
        else:
            row = (f"{turn}", f"{c_rate:.0f}%", f"{other_rate:.0f}%", f"{c_rate - other_rate:+.0f}")
        table_rows.append(row)
    table = table_ax.table(cellText=table_rows, cellLoc="center", loc="upper center",
                           colLabels=["轮次", "C 组", config.other_key, config.gap_label],
                           bbox=(0, 0.17, 1, 0.74))
    table.auto_set_font_size(False)
    table.set_fontsize(10)
    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor("white")
        cell.set_facecolor("#E8ECF5" if row == 0 else "#F5F7FB")
        cell.set_text_props(color=ink if col < 3 else navy, weight="bold" if row == 0 else "normal")

    image = output_dir / f"{config.filename}.png"
    figure.savefig(image, dpi=200, facecolor="white")
    plt.close(figure)
    print(image)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--workbook", type=Path, default=ROOT / "B-C-D-E_逐轮变异体状态.xlsx")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "折线图")
    args = parser.parse_args()
    counts = read_kill_counts(args.workbook)
    rates = {g: [100 * n / len(SAMPLE_IDS) for n in ends] for g, ends in counts.items()}
    rates["论文"] = [100 * n / PAPER_SAMPLE_COUNT for n in accumulate(PAPER_NEW_KILLS)]
    configure_fonts()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for config in COMPARISONS:
        draw_comparison(config, rates, args.output_dir)


if __name__ == "__main__":
    main()
