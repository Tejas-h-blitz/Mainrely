const CONTAINER_DIRECTORIES = new Set([
  "src",
  "packages",
  "apps",
  "services",
  "lib",
  "backend",
  "frontend",
]);

const IGNORED_DIRECTORIES = new Set([
  "docs",
  ".github",
  "node_modules",
  "dist",
  "vendor",
]);

const LOCKFILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "cargo.lock",
  "gemfile.lock",
  "composer.lock",
  "poetry.lock",
  "pipfile.lock",
  "uv.lock",
  "go.sum",
]);

export type DetectedComponent = {
  name: string;
  paths: string[];
};

export function detectComponents(
  filePaths: readonly string[],
): DetectedComponent[] {
  const grouped = new Map<string, Set<string>>();

  for (const rawPath of filePaths) {
    const path = rawPath.replace(/\\/g, "/");
    const segments = path.split("/");
    if (
      path.length === 0 ||
      path.startsWith("/") ||
      segments.some(
        (segment) => segment === "" || segment === "." || segment === "..",
      )
    ) {
      continue;
    }

    const normalizedSegments = segments.map((segment) => segment.toLowerCase());
    if (
      normalizedSegments.some((segment) => IGNORED_DIRECTORIES.has(segment))
    ) {
      continue;
    }

    const filename = normalizedSegments[normalizedSegments.length - 1];
    if (LOCKFILES.has(filename) || filename.endsWith(".lock")) {
      continue;
    }

    let name: string;
    let pathPrefix: string;
    if (segments.length === 1) {
      name = "root";
      pathPrefix = segments[0];
    } else {
      const topLevel = segments[0];
      if (
        CONTAINER_DIRECTORIES.has(topLevel.toLowerCase()) &&
        segments.length >= 3
      ) {
        name = `${topLevel}/${segments[1]}`;
        pathPrefix = `${topLevel}/${segments[1]}/`;
      } else {
        name = topLevel;
        pathPrefix = `${topLevel}/`;
      }
    }

    const paths = grouped.get(name) ?? new Set<string>();
    paths.add(pathPrefix);
    grouped.set(name, paths);
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, paths]) => ({
      name,
      paths: [...paths].sort((left, right) => left.localeCompare(right)),
    }));
}
