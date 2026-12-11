param(
    [Parameter(Mandatory=$true)][string]$Javac,
    [Parameter(Mandatory=$true)][string]$BundlePool
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path $PSScriptRoot -Parent
$project = Join-Path $root 'org.vertex.abap.ui'
# The version is the bundle's own, from its manifest - a number written here went stale at the first bump.
$baseVersion = ([regex]::Match([IO.File]::ReadAllText((Join-Path $project 'META-INF/MANIFEST.MF')), 'Bundle-Version:\s*([0-9]+\.[0-9]+\.[0-9]+)\.qualifier')).Groups[1].Value
if (!$baseVersion) { throw 'META-INF/MANIFEST.MF names no Bundle-Version x.y.z.qualifier.' }
$version = $baseVersion + '.' + (Get-Date -Format 'yyyyMMddHHmmss')
$out = Join-Path $root ('target/eclipse-' + $version)
$classes = Join-Path $out 'classes'
$site = Join-Path $out 'site'
New-Item -ItemType Directory -Path $classes,(Join-Path $site 'plugins'),(Join-Path $site 'features') -Force | Out-Null
& node (Join-Path $PSScriptRoot 'prepare.js')
if ($LASTEXITCODE -ne 0) { throw 'Assistant preparation failed.' }
$sources = @(Get-ChildItem (Join-Path $project 'src') -Recurse -Filter '*.java' | ForEach-Object FullName)
& $Javac --release 21 -encoding UTF-8 -cp (Join-Path $BundlePool '*') -d $classes @sources
if ($LASTEXITCODE -ne 0) { throw 'Java compilation failed.' }

function Read-ZipText([string]$file, [string]$entry) {
    $zip = [IO.Compression.ZipFile]::OpenRead($file)
    try { $reader = [IO.StreamReader]::new($zip.GetEntry($entry).Open()); try { return $reader.ReadToEnd() } finally { $reader.Dispose() } }
    finally { $zip.Dispose() }
}
function Add-Text($zip, [string]$name, [string]$text) {
    $entry = $zip.CreateEntry($name)
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write($text) } finally { $writer.Dispose() }
}
function Add-Files($zip, [string]$directory, [string]$prefix) {
    foreach ($file in Get-ChildItem -LiteralPath $directory -File -Recurse) {
        $name = $prefix + $file.FullName.Substring($directory.Length + 1).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $name) | Out-Null
    }
}
$content = Read-ZipText (Join-Path $root 'docs/content.jar') 'content.xml'
[xml]$metadata = $content
$old = ($metadata.repository.units.unit | Where-Object { $_.id -eq 'org.vertex.abap.ui' } | Select-Object -First 1).version
if (!$old) { throw 'Expected a PDE-exported repository in docs/ as the packaging template.' }
$content = $content.Replace($old, $version)
$content = [regex]::Replace($content, "(name='p2.timestamp' value=')[0-9]+", ('${1}' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()))
# The template can predate a new adapter dependency; p2 must resolve it too.
[xml]$updatedMetadata = $content
$requirements = ($updatedMetadata.repository.units.unit | Where-Object id -eq 'org.vertex.abap.ui').requires
# The version ranges come from the manifest too: the template's are PDE's 0.0.0, which let p2 pick any version.
$manifestText = [IO.File]::ReadAllText((Join-Path $project 'META-INF/MANIFEST.MF')) -replace '\r?\n ', ''
foreach ($header in @(@{Name='Require-Bundle'; Namespace='osgi.bundle'; Attribute='bundle-version'}, @{Name='Import-Package'; Namespace='java.package'; Attribute='version'})) {
    $match = [regex]::Match($manifestText, '(?m)^' + $header.Name + ':\s*([^\r\n]+)')
    foreach ($clause in [regex]::Matches($match.Groups[1].Value, '(?:[^,"]|"[^"]*")+') | ForEach-Object { $_.Value.Trim() } | Where-Object { $_ }) {
        $name = $clause.Split(';')[0].Trim()
        $declared = [regex]::Match($clause, ';\s*' + $header.Attribute + '\s*=\s*"([^"]+)"')
        $range = if ($declared.Success) { $declared.Groups[1].Value } else { '0.0.0' }
        $dependency = @($requirements.required | Where-Object { $_.namespace -eq $header.Namespace -and $_.name -eq $name }) | Select-Object -First 1
        if (!$dependency) {
            $dependency = $updatedMetadata.CreateElement('required')
            $dependency.SetAttribute('namespace', $header.Namespace)
            $dependency.SetAttribute('name', $name)
            $requirements.AppendChild($dependency) | Out-Null
        }
        $dependency.SetAttribute('range', $range)
    }
}
$requirements.SetAttribute('size', [string]$requirements.ChildNodes.Count)

# The feature's imports, with their ranges, come from feature.xml; the template's predate them.
$featureText = [IO.File]::ReadAllText((Join-Path $root 'org.vertex.abap.feature/feature.xml'))
if (!$featureText.Contains($baseVersion + '.qualifier')) { throw ('feature.xml is not at ' + $baseVersion + '.qualifier, the bundle version.') }
[xml]$featureXml = $featureText
$featureRequirements = ($updatedMetadata.repository.units.unit | Where-Object id -eq 'org.vertex.abap.feature.feature.group').requires
foreach ($import in @($featureXml.feature.requires.import)) {
    $name = $import.plugin
    $range = '0.0.0'
    if ($import.version) {
        $parts = $import.version.Split('.')
        $range = switch ($import.match) {
            'compatible'     { '[' + $import.version + ',' + ([int]$parts[0] + 1) + '.0.0)' }
            'equivalent'     { '[' + $import.version + ',' + $parts[0] + '.' + ([int]$parts[1] + 1) + '.0)' }
            'perfect'        { '[' + $import.version + ',' + $import.version + ']' }
            'greaterOrEqual' { $import.version }
            default          { throw ('feature.xml import ' + $name + ' has an unsupported match: ' + $import.match) }
        }
    }
    $dependency = @($featureRequirements.required | Where-Object { $_.namespace -eq 'org.eclipse.equinox.p2.iu' -and $_.name -eq $name }) | Select-Object -First 1
    if (!$dependency) { throw ('feature.xml imports ' + $name + ', which the docs/ template has no requirement for. Re-export the template with PDE.') }
    $dependency.SetAttribute('range', $range)
}
$content = $updatedMetadata.OuterXml

$binary = Join-Path $site ('plugins/org.vertex.abap.ui_' + $version + '.jar')
$zip = [IO.Compression.ZipFile]::Open($binary, 'Create')
try {
    $manifest = [IO.File]::ReadAllText((Join-Path $project 'META-INF/MANIFEST.MF')).Replace($baseVersion + '.qualifier', $version)
    Add-Text $zip 'META-INF/MANIFEST.MF' ($manifest.TrimEnd() + "`r`n`r`n")
    Add-Text $zip 'plugin.xml' ([IO.File]::ReadAllText((Join-Path $project 'plugin.xml')))
    Add-Files $zip $classes ''
    Add-Files $zip (Join-Path $project 'resources') 'resources/'
    Add-Files $zip (Join-Path $project 'assistant') 'assistant/'
} finally { $zip.Dispose() }

# Preserve PDE-generated feature and source manifests and update exact versions.
foreach ($item in @(
    @{ Folder='features'; Id='org.vertex.abap.feature' },
    @{ Folder='features'; Id='org.vertex.abap.feature.source' },
    @{ Folder='plugins'; Id='org.vertex.abap.ui.source' }
)) {
    $template = Join-Path $root ('docs/' + $item.Folder + '/' + $item.Id + '_' + $old + '.jar')
    $target = Join-Path $site ($item.Folder + '/' + $item.Id + '_' + $version + '.jar')
    $inputZip = [IO.Compression.ZipFile]::OpenRead($template)
    $outputZip = [IO.Compression.ZipFile]::Open($target, 'Create')
    try {
        foreach ($entry in $inputZip.Entries) {
            if ($entry.FullName.EndsWith('/') -or $entry.FullName.EndsWith('.java')) { continue }
            if ($item.Id -eq 'org.vertex.abap.feature' -and $entry.FullName -eq 'feature.xml') {
                $built = $featureText.Replace($baseVersion + '.qualifier', $version)
                $built = [regex]::Replace($built, '(<plugin\s[^>]*?version=")0\.0\.0(")', ('${1}' + $version + '${2}'))
                if ($built -notmatch ('<plugin\s[^>]*?version="' + [regex]::Escape($version) + '"')) { throw 'feature.xml: the plugin version was not set.' }
                Add-Text $outputZip $entry.FullName $built
                continue
            }
            $reader = [IO.StreamReader]::new($entry.Open())
            try { Add-Text $outputZip $entry.FullName ($reader.ReadToEnd().Replace($old, $version)) }
            finally { $reader.Dispose() }
        }
        if ($item.Id -eq 'org.vertex.abap.ui.source') { Add-Files $outputZip (Join-Path $project 'src') '' }
    } finally { $inputZip.Dispose(); $outputZip.Dispose() }
}

[xml]$artifacts = (Read-ZipText (Join-Path $root 'docs/artifacts.jar') 'artifacts.xml').Replace($old, $version)
foreach ($artifact in $artifacts.repository.artifacts.artifact) {
    $folder = if ($artifact.classifier -eq 'osgi.bundle') { 'plugins' } else { 'features' }
    $file = Join-Path $site ($folder + '/' + $artifact.id + '_' + $version + '.jar')
    foreach ($property in @($artifact.properties.property)) {
        if ($property.name -eq 'download.size') { $property.SetAttribute('value', [string](Get-Item $file).Length) }
        elseif ($property.name -like '*checksum*') { $artifact.properties.RemoveChild($property) | Out-Null }
    }
    $hash = $artifacts.CreateElement('property')
    $hash.SetAttribute('name', 'download.checksum.sha-256')
    $hash.SetAttribute('value', (Get-FileHash $file -Algorithm SHA256).Hash.ToLowerInvariant())
    $artifact.properties.AppendChild($hash) | Out-Null
    $artifact.properties.SetAttribute('size', [string]$artifact.properties.ChildNodes.Count)
}
foreach ($pair in @(@{Name='content'; Text=$content}, @{Name='artifacts'; Text=$artifacts.OuterXml})) {
    $zip = [IO.Compression.ZipFile]::Open((Join-Path $site ($pair.Name + '.jar')), 'Create')
    try { Add-Text $zip ($pair.Name + '.xml') $pair.Text } finally { $zip.Dispose() }
}
$archive = Join-Path $out ('vertex-eclipse-' + $version + '.zip')
$zip = [IO.Compression.ZipFile]::Open($archive, 'Create')
try { Add-Files $zip $site '' } finally { $zip.Dispose() }
# Windows .NET CreateFromDirectory emits backslashes, which p2 cannot resolve.
# Check actual ZIP entry names, not just the files in the staging directory.
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($artifact in $artifacts.repository.artifacts.artifact) {
        $folder = if ($artifact.classifier -eq 'osgi.bundle') { 'plugins' } else { 'features' }
        $entry = $folder + '/' + $artifact.id + '_' + $version + '.jar'
        if (!$zip.GetEntry($entry)) { throw "Install archive is missing $entry" }
    }
    if (@($zip.Entries | Where-Object { $_.FullName.Contains('\') }).Count) {
        throw 'Install archive contains invalid backslash paths.'
    }
} finally { $zip.Dispose() }
Write-Output "Update site: $site"
Write-Output "Install archive: $archive"
