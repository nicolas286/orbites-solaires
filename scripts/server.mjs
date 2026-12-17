import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import {reliefRoot,reliefWindow} from "../public/terrain/hrsc/grid.js";
import {photoRoot,parseTile} from "../public/terrain/photo-grid.js";

async function photoResponse(req,res,path,root,online){
  const suffix=path.slice(root.length);
  const eco=suffix.startsWith("eco/");
  const key=suffix.slice(eco?4:0,-5);
  const tile=parseTile(key);
  if(!suffix.endsWith(".webp") || !tile) return res.writeHead(404).end();
  if(req.method!=="GET") return res.writeHead(405).end();
  if(root!==photoRoot(tile.body,tile.level))
    return res.writeHead(307,{"Location":photoRoot(tile.body,tile.level)+suffix,"Cache-Control":"no-store"}).end();
  try{
    const {loadPhoto}=await import("./photos.mjs");
    const {bytes,persistent}=await loadPhoto(key,eco,online,()=>res.destroyed) ?? {};
    res.writeHead(bytes?.length ? 200 : 204,{
      "Content-Type":"image/webp",
      "Cache-Control":persistent ? "public,max-age=31536000,immutable" : "no-store",
    }).end(bytes);
  }catch(err){
    if(online) console.warn("Photo",key,err.cause?.message || err.message);
    res.writeHead(204,{"Cache-Control":"no-store"}).end();
  }
}

async function elevationResponse(req,res,path,online){
  const pair=/^(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})\.bin$/.exec(path.slice(reliefRoot.length));
  if(!pair || !reliefWindow(+pair[1],+pair[2])) return res.writeHead(404).end();
  if(req.method!=="GET") return res.writeHead(405).end();
  try{
    const {elevationTile}=await import("./elevation.mjs");
    const bytes=await elevationTile(+pair[1],+pair[2],online);
    res.writeHead(200,{"Content-Type":"application/octet-stream","Cache-Control":"public,max-age=31536000,immutable"}).end(bytes);
  }catch(err){
    if(online) console.warn("HRSC",path,err.cause?.message || err.message);
    res.writeHead(204,{"Cache-Control":"no-store"}).end();
  }
}

const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".html": "text/html",
  ".json": "application/json",
  ".etc": "application/octet-stream",
};
export async function serve(port = 0, online = false) {
  const csp = (await readFile("netlify.toml", "utf8")).match(/Content-Security-Policy = "(.+)"/)[1];
  const server = createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    if(path==="/terrain/photos.json")
      return res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"}).end('{"enabled":true,"relief":true}');
    if(path.startsWith(reliefRoot)) return elevationResponse(req,res,path,online);
    for(const root of [photoRoot(499,0),photoRoot(499,1),photoRoot(301)])
      if(path.startsWith(root)) return photoResponse(req,res,path,root,online);
    const file = resolve("public", "." + (path === "/" ? "/index.html" : path));
    try {
      if (!file.startsWith(resolve("public") + sep)) throw Error();
      const bytes = await readFile(file);
      res.writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
        "Content-Security-Policy": csp,
        "Cache-Control": "no-store",
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = await serve(Number(process.argv[2] || 8080),process.env.ORBITES_OFFLINE!=="1");
  console.log("Orbites · http://127.0.0.1:" + server.address().port + "/");
}
