/**
 * What the DevOps tool knows about each language: how to spot it, and the checks
 * a team runs for it. Copied from `languages.json` in
 * BPForbes/Devops-Multi-Agent-Team-Skill at commit 99a4647 (`detect` and
 * `validate`), so the "What if" demo sets a project up as the tool would. Update
 * it together with the commit named on the DevOps team page.
 */
export interface ToolLanguage {
  readonly id: string;
  readonly name: string;
  /** Exact file names, or `*.ext`. */
  readonly files?: readonly string[];
  /** Exact paths from the project's root. */
  readonly paths?: readonly string[];
  readonly extensions?: readonly string[];
  /** The checks the tool runs, in its own order and words. */
  readonly checks: readonly string[];
}

export const TOOL_LANGUAGES: readonly ToolLanguage[] = [
  { id: "c", name: "C", extensions: [".c"], checks: ["<project build, e.g. make | cmake --build build | meson compile -C build>", "<project tests, e.g. make test | ctest --test-dir build --output-on-failure>", "build once with -Wall -Wextra -Werror and once with -fsanitize=address,undefined", "clang-tidy <changed .c files>", "cppcheck --enable=warning,performance --error-exitcode=1 <changed paths>"] },
  { id: "cpp", name: "C++", extensions: [".cpp", ".cc", ".cxx", ".hpp", ".hh", ".cppm", ".ixx", ".mpp", ".c++", ".ipp", ".tpp", ".inl"], checks: ["cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Debug && cmake --build build", "ctest --test-dir build --output-on-failure", "clang-format --dry-run --Werror <changed files>", "clang-tidy -p build <changed files>", "rebuild with -fsanitize=address,undefined (and thread for concurrent code)"] },
  { id: "asm", name: "Assembly", extensions: [".s", ".S", ".asm", ".nasm"], checks: ["assemble every changed file for each supported architecture (as / nasm / cross as)", "run the C and ASM interop tests the project defines", "objdump -d <object> and compare the changed symbols with their C declarations"] },
  { id: "rust", name: "Rust", files: ["Cargo.toml"], extensions: [".rs"], checks: ["cargo build --locked", "cargo fmt --check", "cargo clippy --locked --all-targets --all-features -- -D warnings", "cargo test --locked --all-targets --all-features", "cargo build --locked --features <each feature set the project ships, e.g. provider>"] },
  { id: "go", name: "Go", files: ["go.mod"], extensions: [".go"], checks: ["test -z \"$(gofmt -l .)\"", "go vet ./...", "staticcheck ./...", "go build ./...", "go test -race ./..."] },
  { id: "csharp", name: "C# / .NET", files: ["*.sln", "*.csproj", "Directory.Build.props"], extensions: [".cs"], checks: ["dotnet restore", "dotnet format --verify-no-changes", "dotnet build --warnaserror", "dotnet test"] },
  { id: "java", name: "Java", files: ["pom.xml", "build.gradle", "build.gradle.kts", "settings.gradle"], extensions: [".java"], checks: ["./gradlew build   (or ./mvnw -B verify)", "./gradlew spotlessCheck checkstyleMain   (if configured)", "./gradlew test"] },
  { id: "kotlin", name: "Kotlin", extensions: [".kt", ".kts"], checks: ["./gradlew build", "./gradlew ktlintCheck detekt   (if configured)", "./gradlew test"] },
  { id: "python", name: "Python", files: ["pyproject.toml", "requirements.txt", "setup.py", "Pipfile"], extensions: [".py", ".pyw", ".pyx", ".pxd"], checks: ["ruff check .", "ruff format --check .", "mypy .   (or pyright)", "pytest -q"] },
  { id: "typescript", name: "TypeScript", files: ["tsconfig.json"], extensions: [".ts", ".tsx", ".mts", ".cts"], checks: ["npm ci", "npm run lint", "npm run typecheck   (or: npx tsc --noEmit)", "npm test", "npm run build"] },
  { id: "javascript", name: "JavaScript", extensions: [".js", ".jsx", ".mjs", ".cjs"], checks: ["npm ci", "npm run lint", "npm test", "node --test   (for projects using the built-in runner)"] },
  { id: "css", name: "CSS / SCSS", extensions: [".css", ".scss", ".less"], checks: ["npx stylelint \"**/*.{css,scss}\"", "run the frontend build and the Verifier smoke in light and dark themes"] },
  { id: "shell", name: "Shell (bash/sh)", extensions: [".sh", ".bash"], checks: ["shellcheck <changed scripts>", "shfmt -d <changed scripts>", "bash -n <changed scripts>", "run the script once with its documented flags in a throwaway directory"] },
  { id: "powershell", name: "PowerShell", extensions: [".ps1", ".psm1"], checks: ["Invoke-ScriptAnalyzer -Path <changed> -Severity Warning,Error", "Invoke-Pester   (if tests exist)", "run the script once with its documented flags in a throwaway directory"] },
  { id: "sql", name: "SQL / migrations", extensions: [".sql"], checks: ["sqlfluff lint <changed .sql> --dialect <dialect>", "apply the migration to an empty database, then to a copy with data, then roll back if reversible", "run the data-access tests against the migrated schema"] },
  { id: "terraform", name: "Terraform / HCL", extensions: [".tf", ".tfvars"], checks: ["terraform fmt -check -recursive", "terraform init -backend=false && terraform validate", "tflint", "checkov -d .   (or trivy config .)"] },
  { id: "containers", name: "Containers (Docker, Compose, Kubernetes, Helm)", files: ["Dockerfile", "docker-compose.yml", "docker-compose.yaml", "compose.yaml", "Chart.yaml", "Containerfile"], extensions: [".dockerfile"], checks: ["hadolint Dockerfile", "docker build --pull=false -t <name>:test .", "docker compose config -q", "helm lint <chart> && helm template <chart> | kubeconform -strict -"] },
  { id: "ci-workflows", name: "CI workflows (GitHub Actions, Buildkite, GitLab)", paths: [".github/workflows", ".buildkite", ".gitlab-ci.yml"], checks: ["actionlint", "check every `uses:` is pinned to a full commit SHA (or an accepted tag) and `permissions:` is least-privilege", "dry-run any workflow script locally"] },
  { id: "html", name: "HTML", extensions: [".html", ".htm"], checks: ["npx html-validate \"**/*.html\"", "run the accessibility check the project uses (axe or pa11y) in the Verifier smoke", "check links on the built site (linkinator or the framework's own)"] },
  { id: "php", name: "PHP", files: ["composer.json"], extensions: [".php", ".phtml"], checks: ["composer validate --strict", "composer install --no-interaction --prefer-dist", "vendor/bin/php-cs-fixer fix --dry-run --diff   (or vendor/bin/phpcs)", "vendor/bin/phpstan analyse   (or vendor/bin/psalm)", "vendor/bin/phpunit"] },
  { id: "ruby", name: "Ruby", files: ["Gemfile", "*.gemspec", "Rakefile"], extensions: [".rb", ".rake", ".ru", ".gemspec"], checks: ["bundle install", "bundle exec rubocop", "bundle exec rspec   (or bin/rails test)", "bundle exec brakeman -q   (Rails apps)"] },
  { id: "dart", name: "Dart / Flutter", files: ["pubspec.yaml"], extensions: [".dart"], checks: ["dart pub get   (flutter pub get)", "dart format --output=none --set-exit-if-changed .", "dart analyze --fatal-infos   (flutter analyze)", "dart test   (flutter test)"] },
  { id: "scala", name: "Scala", files: ["build.sbt"], extensions: [".scala", ".sc"], checks: ["sbt compile", "sbt scalafmtCheckAll", "sbt test", "sbt \"scalafixAll --check\"   (if configured)"] },
  { id: "swift", name: "Swift", files: ["Package.swift"], extensions: [".swift"], checks: ["swift build", "swift test", "swiftlint --strict", "swift format lint --recursive Sources Tests"] },
  { id: "perl", name: "Perl", files: ["cpanfile"], extensions: [".pl", ".pm", ".t", ".pod", ".psgi"], checks: ["perl -c <changed .pl/.pm files>", "perlcritic --severity 3 <paths>", "prove -lr t/"] },
  { id: "lua", name: "Lua", files: ["*.rockspec"], extensions: [".lua"], checks: ["luacheck .", "stylua --check .", "busted"] },
  { id: "gdscript", name: "GDScript (Godot)", files: ["project.godot"], extensions: [".gd"], checks: ["gdformat --check <paths>", "gdlint <paths>", "godot --headless --path . --import   (once, builds the import cache)", "godot --headless --path . -s addons/gut/gut_cmdln.gd -gexit   (GUT; or the GdUnit4 runner)"] },
  { id: "zig", name: "Zig", files: ["build.zig"], extensions: [".zig"], checks: ["zig fmt --check .", "zig build", "zig build test", "zig build -Doptimize=ReleaseSafe test"] },
  { id: "wasm", name: "WebAssembly", files: ["wasm-pack.toml"], extensions: [".wat"], checks: ["wasm-tools validate <module>.wasm", "wasm-opt <in>.wasm -O2 -o <out>.wasm   (binaryen; compare size and run tests after)", "wat2wasm <file>.wat -o /dev/null   (wabt)", "run the module's tests under the project's runtime (wasmtime, or node)"] },
  { id: "fortran", name: "Fortran", files: ["fpm.toml"], extensions: [".f90", ".f95", ".f03", ".f08", ".f", ".for", ".fpp"], checks: ["fpm build", "fpm test", "fprettify --diff <files>", "gfortran -Wall -Wextra -fcheck=all -g <files>   (debug run with runtime checks)"] },
  { id: "cobol", name: "COBOL", extensions: [".cob", ".cbl", ".cpy"], checks: ["cobc -x -Wall -o build/prog src/*.cbl", "run the program with a fixed input file and compare the output file byte for byte", "cobol-check   (if configured)"] },
  { id: "r", name: "R", files: ["renv.lock", "*.Rproj"], extensions: [".R", ".Rmd"], checks: ["Rscript -e 'renv::restore()'", "Rscript -e 'lintr::lint_dir()'", "Rscript -e 'styler::style_dir(dry = \"fail\")'", "Rscript -e 'testthat::test_local()'", "R CMD check .   (packages)"] },
  { id: "julia", name: "Julia", files: ["Project.toml"], extensions: [".jl"], checks: ["julia --project -e 'using Pkg; Pkg.instantiate()'", "julia --project -e 'using JuliaFormatter; format(\".\"; verbose=true)' then git diff --exit-code", "julia --project -e 'using Pkg; Pkg.test()'", "run Aqua.jl and JET.jl checks if the project has them"] },
  { id: "haskell", name: "Haskell", files: ["stack.yaml", "*.cabal"], extensions: [".hs", ".lhs"], checks: ["cabal build all", "cabal test all", "ormolu --mode check $(git ls-files '*.hs')", "hlint ."] },
  { id: "ocaml", name: "OCaml", files: ["dune-project"], extensions: [".ml", ".mli"], checks: ["opam install . --deps-only --with-test", "dune build @check", "dune build @fmt", "dune runtest"] },
  { id: "erlang", name: "Erlang", files: ["rebar.config"], extensions: [".erl", ".hrl"], checks: ["rebar3 compile", "rebar3 fmt --check   (erlfmt plugin)", "rebar3 eunit", "rebar3 ct", "rebar3 xref", "rebar3 dialyzer"] },
  { id: "elixir", name: "Elixir", files: ["mix.exs"], extensions: [".ex", ".exs"], checks: ["mix deps.get", "mix format --check-formatted", "mix compile --warnings-as-errors", "mix credo --strict", "mix test", "mix dialyzer   (dialyxir)"] },
  { id: "clojure", name: "Clojure / ClojureScript", files: ["deps.edn", "project.clj"], extensions: [".clj", ".cljs", ".cljc"], checks: ["clj-kondo --lint src test", "clojure -M:cljfmt check   (or cljfmt check)", "clojure -X:test   (or lein test)"] },
  { id: "fsharp", name: "F#", files: ["*.fsproj"], extensions: [".fs", ".fsx"], checks: ["dotnet restore", "dotnet fantomas --check .", "dotnet build --warnaserror", "dotnet test"] },
  { id: "lean", name: "Lean 4", files: ["lean-toolchain", "lakefile.lean", "lakefile.toml"], extensions: [".lean"], checks: ["lake build", "lake test   (only if the project defines a test driver)"] },
];
