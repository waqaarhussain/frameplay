#!/usr/bin/env python3
"""Apply the FramePlay identity overlay to the pinned native source."""
from pathlib import Path
import re
import plistlib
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
        'https://github.com/waqaarhussain/frameplay', 1)
replace('Sources/CoreModels/AppLinks.swift',
        'https://plozz.app/privacy/',
        'https://github.com/waqaarhussain/frameplay/blob/main/PRIVACY.md')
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
replace('tools/build-unsigned-ipa.py', "    receipt = verify_and_unsign(app, platform, run)\n    ipa = evidence /", "    receipt = verify_and_unsign(app, platform, run)\n    # A vendor framework can be executable but read-only (0555). Re-signers\n    # must be able to rewrite it, including after extracting on Windows.\n    for path in app.rglob('*'):\n        if not path.is_symlink() and path.is_file():\n            path.chmod(path.stat().st_mode | 0o200)\n    ipa = evidence /", 1)
if 'Read-only IPA member cannot be re-signed:' not in (root / 'tools/build-unsigned-ipa.py').read_text():
    replace('tools/build-unsigned-ipa.py', "        packaged_info = plistlib.loads(archive.read(f\"Payload/{app.name}/Info.plist\"))", "        for entry in archive.infolist():\n            mode = entry.external_attr >> 16\n            if (mode & 0o170000) == 0o100000 and not (mode & 0o200):\n                raise ValueError(f\"Read-only IPA member cannot be re-signed: {entry.filename}\")\n        packaged_info = plistlib.loads(archive.read(f\"Payload/{app.name}/Info.plist\"))", 1)
replace('tools/build-unsigned-ipa.py', 'f"Plozz-{platform}-unsigned.ipa"', 'f"FramePlay-{platform}-unsigned.ipa"')
replace('tools/tests/test_unsigned_ipa.py', 'com.thatcube.Plozz', 'com.waqaarhussain.FramePlay')
replace('tools/tests/test_unsigned_ipa.py', 'Plozz-ios-unsigned.ipa', 'FramePlay-ios-unsigned.ipa')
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
glyphs = {
    'f': ['0111','0100','1110','0100','0100','0100','0100'],
    'r': ['0000','0000','1011','1100','1000','1000','1000'],
    'a': ['0000','0000','0110','0001','0111','1001','0111'],
    'm': ['00000','00000','11010','10101','10101','10101','10101'],
    'e': ['0000','0000','0110','1001','1111','1000','0111'],
    'p': ['0000','0000','1110','1001','1110','1000','1000'],
    'l': ['110','010','010','010','010','010','011'],
    'y': ['0000','0000','1001','1001','0111','0001','1110'],
}
paths = []
x = 0
for letter in 'frameplay':
    rows = glyphs[letter]
    for y, row in enumerate(rows):
        for col, bit in enumerate(row):
            if bit == '1':
                paths.append(f'M{x + col * 2} {7 + y * 2}h2v2h-2z')
    x += (len(rows[0]) + 1) * 2
wordmark = f'<svg xmlns="http://www.w3.org/2000/svg" width="{x}" height="28" viewBox="0 0 {x} 28" role="img" aria-label="FramePlay"><title>FramePlay</title><path fill="#52DFC0" d="{"".join(paths)}"/></svg>\n'
for catalogue in ('App/Resources/Assets.xcassets', 'App/PlozziOS/Assets.xcassets'):
    (root / catalogue / 'PlozzWordmark.imageset/plozz-wordmark.svg').write_text(wordmark)
# Update product mentions in user-facing Swift text without renaming modules,
# resource identifiers, API routes, copyright notices or attribution records.
ui_call = re.compile(r'(?:Text|Label|navigationTitle|accessibilityLabel|SettingsSectionGroup)\(')
for folder in ('Sources', 'App/PlozziOS', 'App/Plozz'):
    for swift in (root / folder).rglob('*.swift'):
        if swift.name in ('SettingsAboutSection.swift', 'SettingsCommunityLinks.swift'):
            continue
        lines = swift.read_text().splitlines(keepends=True)
        updated = [re.sub(r'\bPlozz\b', 'FramePlay', line)
                   if ui_call.search(line) and '"' in line else line for line in lines]
        if updated != lines:
            swift.write_text(''.join(updated))
replace('Sources/CoreModels/ExternalPlayer.swift', 'case .builtIn: "Plozz"', 'case .builtIn: "FramePlay"')
replace('Sources/FeatureSettings/SettingsCommunityLinks.swift',
        'Scan to view the Plozz GitHub repository', 'Scan to view the FramePlay GitHub repository')
# Permission descriptions keep their existing reviewed languages. Only the
# untranslated product-name token changes, using a mechanical substitution.
permission_catalog = root / 'App/Resources/InfoPlist.xcstrings'
permission_catalog.write_text(re.sub(r'\bPlozz\b', 'FramePlay', permission_catalog.read_text()))
# Preserve all original licence, attribution, copyright files.
about = 'Sources/FeatureSettings/SettingsAboutSection.swift'
# Keep attribution and licensing accessible without introducing a second brand on the app's About screen.
about_target = root / about
about_content = about_target.read_text()
old_about = 'Text("Bring all of your media together into one unified experience. Free forever and open source.")'
previous_about = 'Text(verbatim: "FramePlay. Based on Plozz by Brandon Moore and contributors. GPLv3 with App Store Exception.")'
frameplay_about = 'Text(verbatim: "FramePlay • Open-source media player. GPLv3 with App Store Exception. Copyright Brandon Moore and contributors.")'
for old in (old_about, previous_about):
    about_content = about_content.replace(old, frameplay_about)
if about_content.count(frameplay_about) != 2:
    raise SystemExit("Unexpected About identity")
# Link the complete notices in both About layouts.
notice = 'Link("Open-source licences and credits", destination: URL(string: "https://github.com/waqaarhussain/frameplay/blob/main/NATIVE.md")!)'
if notice not in about_content:
    about_content = about_content.replace('PrivacyPolicyLink()', notice + '\n                        PrivacyPolicyLink()')
about_target.write_text(about_content)
# Do not send users to the upstream app's community as if it were our own.
community = root / 'Sources/FeatureSettings/SettingsCommunityLinks.swift'
community_content = community.read_text()
community_content = community_content.replace('        SettingsCommunityCard.discord(compact: compact)\n', '')
community_content = community_content.replace('Scan to join the Plozz Discord community', 'Scan to view project support')
community.write_text(community_content)
links = root / 'Sources/CoreModels/AppLinks.swift'
links.write_text(links.read_text().replace('https://plozz.app/discord', 'https://github.com/waqaarhussain/frameplay/issues'))
# XML comments containing the upstream command flag have invalid double
# hyphens. The isolated entitlement dictionaries are intentionally empty.
for entitlement in ('App/Resources/Plozz.branded.entitlements',
                    'App/PlozziOS/PlozziOS.branded.entitlements',
                    'TopShelf/TopShelf.branded.entitlements'):
    (root / entitlement).write_bytes(plistlib.dumps({}))
print('Applied FramePlay identity, teal accents and isolated build configuration.')
