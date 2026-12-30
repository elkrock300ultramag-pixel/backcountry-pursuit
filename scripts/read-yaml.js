// Parse real YAML, including multiline and escaped strings, as Pages CMS writes it.
const { execFileSync } = require('node:child_process');
const parser = `
import json, sys, yaml
data = yaml.load(sys.stdin.read(), Loader=yaml.BaseLoader)
if not isinstance(data, dict) or any(not isinstance(v, str) for v in data.values()):
    raise ValueError("Expected a mapping of scalar content fields")
print(json.dumps(data, ensure_ascii=False))
`;
function readYaml(source) {
  return JSON.parse(execFileSync('python3', ['-c', parser], { input: source, encoding: 'utf8' }));
}
function readFrontmatter(source) {
  const input = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = input.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) throw new Error('Missing or unclosed YAML frontmatter');
  return { data: readYaml(match[1]), body: input.slice(match[0].length).trim() };
}
module.exports = { readYaml, readFrontmatter };
