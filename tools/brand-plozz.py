#!/usr/bin/env python3
"""Apply the narrowly scoped FramePlay overlay to the pinned Plozz source."""
from pathlib import Path
import re
import sys

root = Path(sys.argv[1]).resolve()

def replace(path, old, new, count=None):
    target = root / path
    content = target.read_text()
    if old not in content:
        if new in content:
            return
        raise SystemExit(f'Upstream changed, refusing unmatched overlay in {path}')
    if count is not None and content.count(old) != count:
        raise SystemExit(f'Unexpected replacement count in {path}')
    target.write_text(content.replace(old, new))

replace('project.yml', 'DEVELOPMENT_TEAM: N8Z5T4AK3X', 'DEVELOPMENT_TEAM: ""', 1)
replace('project.yml', 'bundleIdPrefix: com.thatcube', 'bundleIdPrefix: com.waqaarhussain', 1)
replace('project.yml', 'com.thatcube.Plozz', 'com.waqaarhussain.FramePlay')
replace('project.yml', 'CFBundleDisplayName: Plozz${PLOZZ_NAME_SUFFIX}', 'CFBundleDisplayName: FramePlay${PLOZZ_NAME_SUFFIX}', 2)
replace('Sources/CoreUI/ThemePalette.swift',
        'Color(red: 0.0, green: 0.643, blue: 0.863) // #00A4DC',
        'Color(red: 0.322, green: 0.875, blue: 0.753) // FramePlay #52DFC0', 1)
replace('Sources/CoreUI/PlozzChannelWordmark.swift', 'Text(verbatim: "plozz")', 'Text(verbatim: "frameplay")', 1)
replace('Sources/CoreModels/AppLinks.swift',
        'https://github.com/brandomoore/Plozz',
        'https://github.com/waqaarhussain/ios-media-player', 1)
# Use upstream's isolated-build entitlements. Cloud/push/domain registrations
# must be provisioned for FramePlay before enabling those integrations.
for path, canonical, branded in [
    ('tools/generate-project.sh', 'App/Resources/Plozz.entitlements', 'App/Resources/Plozz.branded.entitlements'),
    ('tools/generate-project.sh', 'TopShelf/TopShelf.entitlements', 'TopShelf/TopShelf.branded.entitlements'),
    ('tools/generate-project.sh', 'App/PlozziOS/PlozziOS.entitlements', 'App/PlozziOS/PlozziOS.branded.entitlements'),
]:
    replace(path, canonical, branded)
replace('tools/generate-project.sh', 'PLOZZ_URL_SCHEME:-plozz}', 'PLOZZ_URL_SCHEME:-frameplay}')
replace('tools/generate-project.sh', '_plozz-pair._tcp', '_frameplay._tcp')
# Keep upstream's verified packaging and source-snapshot implementation.
replace('tools/build-unsigned-ipa.py', 'com.thatcube.Plozz.selfbuild', 'com.waqaarhussain.FramePlay.selfbuild')
replace('tools/build-unsigned-ipa.py', '" Self-build"', '""')
replace('tools/build-unsigned-ipa.py', '_plozz-self._tcp', '_frameplay._tcp')
replace('tools/build-unsigned-ipa.py', 'plozz-selfbuild', 'frameplay')
replace('tools/build-unsigned-ipa.py', 'f"Plozz-{platform}-unsigned.ipa"', 'f"FramePlay-{platform}-unsigned.ipa"')
# Asset identifiers stay stable so all native layout and animation code stays
# intact. Recolour vector logo artwork without changing its geometry.
for catalogue in ('App/Resources/Assets.xcassets', 'App/PlozziOS/Assets.xcassets'):
    for asset in (root / catalogue).glob('Plozz*/*.svg'):
        content = asset.read_text()
        content = re.sub(r'#00a4dc', '#52DFC0', content, flags=re.I)
        content = re.sub(r'#72daff', '#9CF3DF', content, flags=re.I)
        asset.write_text(content)
# The native logo wordmark is vector geometry, so replace it with a simple
# vector FramePlay wordmark while retaining the resource and Swift symbols.
wordmark = '''<svg xmlns="http://www.w3.org/2000/svg" width="176" height="28" viewBox="0 0 176 28" role="img" aria-label="FramePlay"><title>FramePlay</title><text x="0" y="22" fill="#52DFC0" font-family="Helvetica,Arial,sans-serif" font-size="25" font-weight="700" letter-spacing="-1">FramePlay</text></svg>\n'''
for catalogue in ('App/Resources/Assets.xcassets', 'App/PlozziOS/Assets.xcassets'):
    (root / catalogue / 'PlozzWordmark.imageset/plozz-wordmark.svg').write_text(wordmark)
# Preserve all original licence, attribution, translation and copyright files.
about = 'Sources/FeatureSettings/SettingsAboutSection.swift'
replace(about,
        'Text("Bring all of your media together into one unified experience. Free forever and open source.")',
        'Text(verbatim: "FramePlay. Based on Plozz by Brandon Moore and contributors. GPLv3 with App Store Exception.")', 2)
print('Applied FramePlay identity, teal accents and isolated build configuration.')
