"""Vytvoří tests/fixture.json z tests/nepritomnost_ukazka.xlsx (listy listopad26 a prosinec26).

Ukázková tabulka je skutečná tabulka nepřítomností se smyšlenými jmény (skutečná data
nepatří do veřejného repozitáře).

Formát odpovídá funkci RozpisCore.modelFromExcelJS: {name, rows: [[{v, fill}]]}.
Potřebuje openpyxl:  python make_fixture.py nepritomnost_ukazka.xlsx fixture.json
"""
import json
import sys

import openpyxl


def fill_key(cell):
    f = cell.fill
    if f is None or not f.fill_type or f.fill_type == "none":
        return None
    c = f.fgColor
    if c is None:
        return None
    if c.type == "rgb" and c.rgb and c.rgb != "00000000":
        return "FF" + str(c.rgb)[-6:].upper()
    if c.type == "theme":
        tint = round((c.tint or 0) * 100)
        return f"theme:{c.theme}" + (f":{tint}" if tint else "")
    if c.type == "indexed":
        return f"indexed:{c.indexed}"
    return None


def value_text(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def sheet_model(ws):
    rows = []
    for r in range(1, ws.max_row + 1):
        cells = [{"v": value_text(ws.cell(r, c).value), "fill": fill_key(ws.cell(r, c))}
                 for c in range(1, ws.max_column + 1)]
        while cells and not cells[-1]["v"] and not cells[-1]["fill"]:
            cells.pop()
        rows.append(cells)
    return {"name": ws.title, "rows": rows}


def main(src, dst):
    wb = openpyxl.load_workbook(src)
    out = {"sheetNames": wb.sheetnames,
           "sheets": {n: sheet_model(wb[n]) for n in ("listopad26", "prosinec26")}}
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
