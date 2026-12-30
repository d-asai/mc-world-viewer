//! Turns a player ID into a name and skin by asking Mojang. The ID is the only thing sent.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};

fn get(url: &str) -> Result<(u16, Vec<u8>), u16> {
    crate::net::get(url, 8, 4 << 20).map_err(|_| 502)
}

/// Ok holds the answer for the page, Err the HTTP status to pass on.
pub fn look_up(id: &str) -> Result<Value, u16> {
    let (status, body) = get(&format!("https://sessionserver.mojang.com/session/minecraft/profile/{id}"))?;
    match status {
        204 | 404 => return Ok(json!({ "name": null })),
        200 => {}
        429 => return Err(429),
        _ => return Err(502),
    }
    let p: Value = serde_json::from_slice(&body).map_err(|_| 502u16)?;
    Ok(json!({ "name": p["name"], "skin": skin(&p) }))
}

fn skin(profile: &Value) -> Option<String> {
    let prop = profile["properties"].as_array()?.iter().find(|x| x["name"] == "textures")?;
    let textures: Value = serde_json::from_slice(&STANDARD.decode(prop["value"].as_str()?).ok()?).ok()?;
    let url = textures["textures"]["SKIN"]["url"].as_str()?;
    let path = url.strip_prefix("http://textures.minecraft.net/").or_else(|| url.strip_prefix("https://textures.minecraft.net/"))?;
    let (status, png) = get(&format!("https://textures.minecraft.net/{path}")).ok()?;
    (status == 200).then(|| format!("data:image/png;base64,{}", STANDARD.encode(png)))
}
