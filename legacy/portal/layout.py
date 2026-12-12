# SPDX-License-Identifier: MIT
"""Small standalone page shell for the preserved legacy authoring markup."""
from html import escape

PORTAL = "https://zarc-labs.github.io/ZARC/"
STUDIO = "https://github.com/zarc-labs/ZARC-Studio"

def e(value):
    return escape(str(value), quote=True)

def status_tags(site):
    return '<p class="notice">Legacy compatibility editor · Authoring only · Native execution NOT RUN</p>'

def page_head(title, lead, meta="", kicker=""):
    return f'<header><p class="kicker">{e(kicker)}</p><h1>{e(title)}</h1><p>{e(lead)}</p>{meta}</header>'

def section(title, body, anchor=""):
    return f'<section id="{e(anchor)}"><h2>{e(title)}</h2>{body}</section>'

def table(headers, rows, caption=""):
    cells = "".join(f'<th scope="col">{e(h)}</th>' for h in headers)
    contents = "".join("<tr>" + "".join(f"<td>{v}</td>" for v in row) + "</tr>" for row in rows)
    return f'<div class="table-wrap"><table><caption>{e(caption)}</caption><thead><tr>{cells}</tr></thead><tbody>{contents}</tbody></table></div>'

def page(site, title, description, path, body, nav, extra_head=""):
    for target in ("engineering-evidence.html", "prototype.html", "architecture.html",
                   "requirements.html", "requirements.html#ZARC-ADOPT-052"):
        body = body.replace(f'href="{target}"', f'href="{PORTAL}{target}"')
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<meta name="description" content="{e(description)}"><title>{e(title)} — ZARC-Studio legacy</title>'
        f'<link rel="stylesheet" href="style.css">{extra_head}</head><body>'
        f'<nav class="top" aria-label="Project navigation"><a href="{STUDIO}">ZARC-Studio</a>'
        f'<a href="{PORTAL}">ZARC engineering portal</a></nav>'
        f'<main>{body}</main><footer><p>Compatibility editor for upstream revision <code>{e(site.checkout)}</code>. '
        '<a href="vendor/three-license.txt">Three.js license</a>.</p></footer></body></html>'
    )
