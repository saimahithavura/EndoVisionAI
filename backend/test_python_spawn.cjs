const { spawn } = require("child_process");

const py = process.argv[2];
const script = process.argv[3];
const img = process.argv[4];

const p = spawn(py, [script, img]);

let stdout = "";
let stderr = "";

p.stdout.on("data", d => stdout += d);
p.stderr.on("data", d => stderr += d);

p.on("error", e => console.log("SPAWN ERROR:", e.message));

p.on("close", code => {
    console.log("EXIT CODE:", code);
    console.log("STDOUT:", stdout);
    console.log("STDERR:", stderr);
});
