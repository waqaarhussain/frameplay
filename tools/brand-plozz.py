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
# Retain native asset identifiers; replace the legacy pixel mascot and wordmark.
logo = '''<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<rect x="5" y="5" width="118" height="118" rx="28" fill="#10191C"/>
<rect x="18" y="18" width="92" height="92" rx="23" fill="#167E75"/>
<path d="M51 37 Q48 35 48 40 V88 Q48 93 52 90 L91 67 Q96 64 91 61 Z" fill="#F3FFFC"/>
</svg>
'''
# A scalable, rounded monoline wordmark for asset-based surfaces.
wordmark = '''<svg xmlns="http://www.w3.org/2000/svg" width="235" height="38" viewBox="0 0 235 38">
<g fill="none" stroke="#52DFC0" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
<path d="M5 32V6H22 M5 18H19 M29 32V6H40Q47 6 47 13Q47 20 40 20H29 M39 20L48 32 M54 32L64 6L74 32 M58 23H70 M81 32V6L93 22L105 6V32 M113 6H130 M113 6V32H131 M113 18H127 M139 32V6H150Q159 6 159 14Q159 22 150 22H139 M166 6V32H182 M185 32L195 6L205 32 M189 23H201 M212 6L222 20L232 6 M222 20V32"/>
</g></svg>
'''
for catalogue in ('App/Resources/Assets.xcassets', 'App/PlozziOS/Assets.xcassets'):
    (root / catalogue / 'PlozzLogo.imageset/plozz_logo.svg').write_text(logo)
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
