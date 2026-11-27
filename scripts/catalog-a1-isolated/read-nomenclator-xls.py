#!/usr/bin/env python3
"""Lee el Excel del nomenclátor ya descargado y escribe filas crudas en JSONL."""

import json
import sys

import xlrd

path = sys.argv[1]
book = xlrd.open_workbook(path)
sheet = book.sheet_by_index(0)


def cell(row, col):
    kind = sheet.cell_type(row, col)
    value = sheet.cell_value(row, col)
    if kind == xlrd.XL_CELL_DATE:
        return xlrd.xldate_as_datetime(value, book.datemode).date().isoformat()
    if kind == xlrd.XL_CELL_NUMBER:
        if float(value).is_integer():
            return str(int(value))
        return str(value).strip()
    if kind == xlrd.XL_CELL_EMPTY:
        return ""
    return str(value).strip()


for index in range(1, sheet.nrows):
    json.dump(
        {
            "cn": cell(index, 0),
            "name": cell(index, 1),
            "drugType": cell(index, 2),
            "genericName": cell(index, 3),
            "laboratoryCode": cell(index, 4),
            "laboratoryName": cell(index, 5),
            "status": cell(index, 6),
            "listedOn": cell(index, 7),
            "contribution": cell(index, 9),
            "pvpWithVat": cell(index, 11),
            "referencePrice": cell(index, 12),
        },
        sys.stdout,
        ensure_ascii=False,
    )
    sys.stdout.write("\n")
