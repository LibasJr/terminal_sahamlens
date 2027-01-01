import fs from "node:fs";
const read = (p) => fs.readFileSync("dist/" + p, "utf8");
let html = read("index.html").replace(/<link rel="(?:manifest|apple-touch-icon|icon)"[^>]*>/g, "")
  .replace(
    /<script[^>]+src="\/([^"]+)"[^>]*><\/script>/,
    (_, p) =>
      '<script type="module">' +
      read(p).replaceAll("</script", "<\\/script") +
      "</script>",
  )
  .replace(
    /<link[^>]+href="\/([^"]+)"[^>]*>/,
    (_, p) => "<style>" + read(p) + "</style>",
  );
fs.writeFileSync("dist/SahamLens.html", html);
