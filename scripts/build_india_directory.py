"""Build the planner's India directory from a local GeoNames IN.zip (CC BY 4.0).

Usage: python scripts/build_india_directory.py path/to/IN.zip
Download from https://download.geonames.org/export/dump/IN.zip
"""
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

STATES = {
    '01': 'Andaman and Nicobar Islands', '02': 'Andhra Pradesh', '03': 'Assam',
    '05': 'Chandigarh', '07': 'Delhi', '09': 'Gujarat', '10': 'Haryana',
    '11': 'Himachal Pradesh', '12': 'Jammu and Kashmir', '13': 'Kerala',
    '14': 'Lakshadweep', '16': 'Maharashtra', '17': 'Manipur', '18': 'Meghalaya',
    '19': 'Karnataka', '20': 'Nagaland', '21': 'Odisha', '22': 'Puducherry',
    '23': 'Punjab', '24': 'Rajasthan', '25': 'Tamil Nadu', '26': 'Tripura',
    '28': 'West Bengal', '29': 'Sikkim', '30': 'Arunachal Pradesh', '31': 'Mizoram',
    '33': 'Goa', '34': 'Bihar', '35': 'Madhya Pradesh', '36': 'Uttar Pradesh',
    '37': 'Chhattisgarh', '38': 'Jharkhand', '39': 'Uttarakhand', '40': 'Telangana',
    '41': 'Ladakh', '52': 'Dadra and Nagar Haveli and Daman and Diu',
}


def build(source):
    places = []
    with ZipFile(source) as archive, archive.open('IN.txt') as lines:
        for line in lines:
            row = line.decode('utf-8').split('\t')
            code, state, population = row[7], row[10], int(row[14])
            if row[8] != 'IN' or row[6] != 'P' or state not in STATES:
                continue
            if code in ('PPLQ', 'PPLH', 'PPLW') or not (population or code.startswith(('PPLA', 'PPLC'))):
                continue
            record = [int(row[0]), row[2], STATES[state], round(float(row[4]), 4), round(float(row[5]), 4)]
            variants = [v for v in row[3].split(',') if re.search(r'[\u0900-\u0d7f\u0600-\u06ff]', v)]
            if variants:
                record.append(variants)
            places.append((population, record))
    return [r for _, r in sorted(places, key=lambda item: -item[0])]


if __name__ == '__main__':
    result = build(sys.argv[1])
    if len({row[2] for row in result}) != len(STATES):
        raise ValueError('Check the state codes before replacing the directory')
    destination = Path(__file__).resolve().parents[1] / 'frontend/public/india-places.json'
    destination.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(len(result), 'places,', sum(len(row[5]) for row in result if len(row) > 5), 'alternate names')
