"""Add files from a staging directory into an APK (zip), preserving each base entry's
compression method (Android 11+ requires resources.arsc uncompressed & aligned).
classes.dex is added STORED (uncompressed) per modern requirements.

Usage: merge_apk.py base.apk out.apk staging_dir
"""
import os, sys, zipfile

base, out, staging = sys.argv[1], sys.argv[2], sys.argv[3]

with zipfile.ZipFile(base) as zin:
    existing = set(zin.namelist())
    additions = []
    for root, _dirs, files in os.walk(staging):
        for fn in files:
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, staging).replace(os.sep, '/')
            if rel in existing:
                print('skip (exists):', rel)
                continue
            additions.append((full, rel))
    with zipfile.ZipFile(out, 'w') as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            new_item = zipfile.ZipInfo(item.filename, date_time=item.date_time)
            new_item.compress_type = item.compress_type  # preserve (arsc: STORED)
            new_item.external_attr = item.external_attr
            zout.writestr(new_item, data)
        for full, rel in additions:
            comp = zipfile.ZIP_STORED if rel.endswith('.dex') else zipfile.ZIP_DEFLATED
            zout.write(full, rel, compress_type=comp)
            print('added:', rel, '(stored)' if comp == zipfile.ZIP_STORED else '')
print(f"wrote {out} ({os.path.getsize(out)/1e6:.1f} MB)")