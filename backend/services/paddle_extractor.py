# -*- coding: utf-8 -*-
import sys
import os
import json
import re
import cv2
import numpy as np
from rapidocr_onnxruntime import RapidOCR

_OCR_ENGINE = None


def get_ocr_engine():
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def preprocess_image(image_path):
    try:
        raw = np.fromfile(image_path, dtype=np.uint8)
        img = cv2.imdecode(raw, cv2.IMREAD_COLOR)
    except Exception:
        img = cv2.imread(image_path)
    if img is None:
        return None
    h, w = img.shape[:2]
    if max(h, w) > 4200:
        scale = 4200 / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def normalize_text(text):
    return re.sub(r'\s+', ' ', text or '').strip()


def clean_po_number(raw):
    if not raw:
        return ""
    digits = re.sub(r'\D', '', str(raw))
    if len(digits) > 10 and digits.startswith('4500'):
        return digits[:10]
    return digits or normalize_text(raw)


def clean_date(d_str):
    if not d_str:
        return ""
    s = d_str.strip()
    noisy_m = re.match(r'^(\d{2})[./-](\d{2})\d*(20\d{2}|19\d{2})\d*$', s)
    if noisy_m:
        day, month, year = int(noisy_m.group(1)), int(noisy_m.group(2)), int(noisy_m.group(3))
        if 1 <= day <= 31 and 1 <= month <= 12 and 1990 <= year <= 2035:
            return f"{year:04d}-{month:02d}-{day:02d}"

    s = s.replace('.', '/').replace('-', '/')
    parts = s.split('/')
    if len(parts) == 3 and all(p.isdigit() for p in parts):
        day, month, year = int(parts[0]), int(parts[1]), int(parts[2])
        if year < 100:
            year += 2000
        if 1 <= day <= 31 and 1 <= month <= 12 and 1990 <= year <= 2035:
            return f"{year:04d}-{month:02d}-{day:02d}"
    return ""


def parse_ven_number(num_str):
    if not num_str:
        return 0.0
    s = re.sub(r'[^\d.,]', '', str(num_str).strip())
    if not s:
        return 0.0
    # SAP / Venezuelan format:
    # 1) "28.800,00" or "1.152,00" -> '.' thousands, ',' decimal
    # 2) "1.800" or "1.000" (no comma, dot followed by 3 digits) -> thousands!
    # 3) "40,000" or "7,50" -> ',' decimal
    # 4) "480.00" -> '.' decimal
    if ',' in s and '.' in s:
        if s.rfind(',') > s.rfind('.'):
            s = s.replace('.', '').replace(',', '.')
        else:
            s = s.replace(',', '')
    elif ',' in s:
        s = s.replace(',', '.')
    elif re.match(r'^\d{1,3}(?:\.\d{3})+$', s):
        s = s.replace('.', '')
    elif s.count('.') > 1:
        last_dot = s.rfind('.')
        s = s[:last_dot].replace('.', '') + s[last_dot:]
    try:
        return float(s)
    except ValueError:
        return 0.0


def format_rif(raw):
    cr = re.sub(r'[^JjVvGgEe0-9]', '', raw or '').upper()
    if len(cr) < 9 or cr[0] not in 'JVGE':
        return ""
    body = cr[1:9]
    dv = cr[9:10] if len(cr) >= 10 else cr[-1]
    return f"{cr[0]}-{body}-{dv}"


def to_blocks(ocr_result):
    blocks = []
    for item in ocr_result:
        box, text = item[0], (item[1] or '').strip()
        if not text:
            continue
        xs = [p[0] for p in box]
        ys = [p[1] for p in box]
        blocks.append({
            "text": text,
            "x": min(xs),
            "y": min(ys),
            "x2": max(xs),
            "y2": max(ys),
            "cx": sum(xs) / 4.0,
            "cy": sum(ys) / 4.0,
        })
    blocks.sort(key=lambda b: (round(b["y"] / 18), b["x"]))
    return blocks


def group_rows(blocks, y_tol=18):
    rows = []
    for b in sorted(blocks, key=lambda item: (item["cy"], item["x"])):
        if not rows or abs(b["cy"] - rows[-1]["cy"]) > y_tol:
            rows.append({"cy": b["cy"], "y": b["y"], "blocks": [b]})
        else:
            rows[-1]["blocks"].append(b)
            rows[-1]["blocks"].sort(key=lambda item: item["x"])
            rows[-1]["cy"] = sum(item["cy"] for item in rows[-1]["blocks"]) / len(rows[-1]["blocks"])
    for r in rows:
        r["text"] = " ".join(b["text"] for b in r["blocks"]).strip()
    return rows


def clean_unit(raw_u):
    u = (raw_u or '').strip()
    ul = u.lower().replace('.', '').replace(' ', '')
    if any(k in ul for k in ['c/u', 'clu', 'ccau', 'cau', 'c/v', 'cu', 'c/u/u', 'u/u']):
        return 'c/u'
    if ul in ('b', 'lb', 'lbs'):
        return 'lb'
    if ul in ('pza', 'pzas', 'pz'):
        return 'PZA'
    if ul in ('und', 'unid', 'unidad'):
        return 'UND'
    if ul in ('kg', 'kgs'):
        return 'KG'
    if ul in ('m', 'mt', 'mts', 'mm'):
        return 'm' if ul == 'm' else ul.upper()
    if 'rollo' in ul:
        return 'ROLLO'
    return u or 'c/u'


def parse_item_specs(spec_lines):
    res = {
        "fabricante1": "",
        "nombre_eq_fab1": "",
        "num_parte1": "",
        "espesor": "",
        "ancho": "",
        "largo": "",
        "diametro": "",
        "temperatura": "",
        "presion": "",
        "tipo_empacadura": "",
        "material": "",
        "fabricante2": "",
        "nombre_eq_fab2": "",
        "num_parte2": "",
        "equivalencias": []
    }
    equivalencias = []
    current_eq = None
    last_field = ""

    def ensure_eq():
        nonlocal current_eq
        if current_eq is None:
            current_eq = {"fabricante": "", "nombre_eq_fab": "", "num_parte": "", "espesor": ""}
            equivalencias.append(current_eq)
        return current_eq

    for line in spec_lines:
        clean_l = (line or '').strip()
        if not clean_l:
            continue

        fab_m = re.match(r'^F[ae]bricantee?\s*[1-9lI]?\s*[:.\uff1a]?\s*(.+)', clean_l, re.IGNORECASE)
        if fab_m:
            val = fab_m.group(1).strip().lstrip(':').strip()
            current_eq = {"fabricante": val, "nombre_eq_fab": "", "num_parte": "", "espesor": ""}
            equivalencias.append(current_eq)
            last_field = "fabricante"
            continue

        nom_eq_m = re.match(r'^No+mbre\s*E[gq](?:uiv)?\.?\s*F[ae]b(?:ric)?\.?\s*[:.\uff1a]?\s*(.+)', clean_l, re.IGNORECASE)
        if nom_eq_m:
            val = nom_eq_m.group(1).strip()
            eq = ensure_eq()
            if eq["nombre_eq_fab"]:
                current_eq = {"fabricante": "", "nombre_eq_fab": val, "num_parte": "", "espesor": ""}
                equivalencias.append(current_eq)
            else:
                eq["nombre_eq_fab"] = val
            last_field = "nombre_eq"
            continue

        part_m = re.match(r'^(?:N[uúio]m\.?\s*Pa[rs]te|NGm\.?\s*Pa[rs]te|N[oó]m\.?\s*Pa[rs]te|n/p)\s*[:.\uff1a]?\s*(.+)', clean_l, re.IGNORECASE)
        if part_m:
            val = part_m.group(1).strip()
            eq = ensure_eq()
            if eq["num_parte"]:
                current_eq = {"fabricante": "", "nombre_eq_fab": "", "num_parte": val, "espesor": ""}
                equivalencias.append(current_eq)
            else:
                eq["num_parte"] = val
            last_field = "num_parte"
            continue

        esp_m = re.search(r'Espesor[^:\uff1a]*[:.\uff1a]\s*(.+)', clean_l, re.IGNORECASE)
        if esp_m:
            val = esp_m.group(1).strip().replace('n/n6', '11/16').replace('n/8', '1/8').replace('1y16', '1/16')
            if not res["espesor"]:
                res["espesor"] = val
            if current_eq is not None and not current_eq["espesor"]:
                current_eq["espesor"] = val
            last_field = "espesor"
            continue

        anc_m = re.search(r'Ancho[^:\uff1a]*[:.\uff1a]\s*(.+)', clean_l, re.IGNORECASE)
        if anc_m and not res["ancho"]:
            res["ancho"] = anc_m.group(1).strip()
            last_field = "ancho"
            continue

        lar_m = re.search(r'Largo[^:\uff1a]*[:.\uff1a]\s*(.+)', clean_l, re.IGNORECASE)
        if lar_m and not res["largo"]:
            res["largo"] = lar_m.group(1).strip()
            last_field = "largo"
            continue

        dia_m = re.search(r'Di[aá]metro[^:\uff1a]*[:.\uff1a]\s*(.+)', clean_l, re.IGNORECASE)
        if dia_m and not res["diametro"]:
            res["diametro"] = dia_m.group(1).strip()
            last_field = "diametro"
            continue

        tipo_m = re.search(r'^Tipo(?:\s+de\s+l[ae]\s+\w+)?\s*[:.\uff1a]\s*(.+)', clean_l, re.IGNORECASE)
        if tipo_m and not res["tipo_empacadura"]:
            res["tipo_empacadura"] = tipo_m.group(1).strip()
            last_field = "tipo"
            continue

        temp_m = re.search(r'Temp(?:eratura)?[^:\uff1a0-9°]*[:.\uff1a]?\s*(\d+.*)', clean_l, re.IGNORECASE)
        if temp_m and not res["temperatura"]:
            res["temperatura"] = temp_m.group(1).strip()
            last_field = "temperatura"
            continue

        pres_m = re.search(r'(?:Presi[oó]n|Clase)[^:\uff1a\']*[:.\uff1a\']\s*(.+)', clean_l, re.IGNORECASE)
        if pres_m and not res["presion"]:
            res["presion"] = pres_m.group(1).strip()
            last_field = "presion"
            continue

        mat_m = re.search(r'Material[^:\uff1a]*[:.\uff1a]\s*(.+)', clean_l, re.IGNORECASE)
        if mat_m and not res["material"]:
            res["material"] = mat_m.group(1).strip()
            last_field = "material"
            continue

        # Inline specs on free-text lines (e.g. "288Grd C, 300 Psi, Ph 0-14, Construccion Trenzado...")
        if not res["temperatura"]:
            inline_t = re.search(r'(\d+\s*(?:Grd\.?\s*C|°\s*[CF]))', clean_l, re.IGNORECASE)
            if inline_t:
                res["temperatura"] = inline_t.group(1).strip()
        if not res["presion"]:
            inline_p = re.search(r'(\d+\s*Psi)', clean_l, re.IGNORECASE)
            if inline_p:
                res["presion"] = inline_p.group(1).strip()
        if not res["diametro"]:
            inline_d = re.search(r'diametro\s+([^,;]+)', clean_l, re.IGNORECASE)
            if inline_d:
                res["diametro"] = inline_d.group(1).strip()

        if last_field == "material" and ':' not in clean_l and not clean_l.isupper() and not re.search(r'Nombre|Fabricante', clean_l, re.IGNORECASE):
            res["material"] = f"{res['material']} {clean_l}".strip()
        else:
            last_field = ""

    if len(equivalencias) >= 1:
        res["fabricante1"] = equivalencias[0]["fabricante"]
        res["nombre_eq_fab1"] = equivalencias[0]["nombre_eq_fab"]
        res["num_parte1"] = equivalencias[0]["num_parte"]
    if len(equivalencias) >= 2:
        res["fabricante2"] = equivalencias[1]["fabricante"]
        res["nombre_eq_fab2"] = equivalencias[1]["nombre_eq_fab"]
        res["num_parte2"] = equivalencias[1]["num_parte"]

    res["equivalencias"] = equivalencias
    return res


def clean_email(raw):
    if not raw:
        return ""
    e = raw.strip()
    e = re.sub(r'hotmail\.?ccom$', 'hotmail.com', e, flags=re.IGNORECASE)
    e = re.sub(r'SBAUXLLUM', '@BAUXILUM', e, flags=re.IGNORECASE)
    e = re.sub(r'SBAUXILUM', '@BAUXILUM', e, flags=re.IGNORECASE)
    return e


def is_boilerplate_table_line(text):
    u = text.upper()
    uc = u.replace(' ', '')
    return any(k in uc for k in [
        "PORREDUCCIONDECOSTOS",
        "LABANDEJADESERVICIOS",
        "BANDEJADESERVICIOSPARA",
        "POS.MATERIAL/SERV",
        "CTD.PEDIDO",
        "PRECIO/UNIDAD",
        "MATERIAL/SERVDENOMINACION"
    ]) or uc in ("NORMAL", "INORMAL", "VALOR")


def extract_po_data(image_path):
    if not os.path.exists(image_path):
        return {"success": False, "error": f"Archivo no encontrado: {image_path}", "datos": {}}

    img = preprocess_image(image_path)
    if img is None:
        return {"success": False, "error": "Error al leer imagen", "datos": {}}

    h, w = img.shape[:2]
    engine = get_ocr_engine()
    ocr_result, _ = engine(img)

    if not ocr_result:
        return {"success": False, "error": "No se detectó texto en el documento", "datos": {}}

    blocks = to_blocks(ocr_result)
    rows = group_rows(blocks, y_tol=max(14, int(h * 0.005)))
    lines = [r["text"] for r in rows]
    full_text = "\n".join(lines)

    data = {
        "tipo_documento": "ORDEN_COMPRA",
        "numero_orden_compra": "",
        "numero_pedido_interno": "",
        "fecha_emision": "",
        "nuestra_referencia": "",
        "pagina_actual": 1,
        "paginas_totales": 1,
        "codigo_formulario": "",
        "cliente_nombre": "",
        "cliente_rif": "",
        "cliente_nit": "",
        "cliente_direccion_fiscal": "",
        "cliente_direccion_entrega": "",
        "cliente_analista_compras": "",
        "cliente_departamento": "",
        "cliente_telefono": "",
        "cliente_fax": "",
        "cliente_email": "",
        "proveedor_nombre": "",
        "proveedor_rif": "",
        "proveedor_nit": "",
        "proveedor_codigo_sector": "",
        "proveedor_direccion": "",
        "proveedor_responsable": "",
        "proveedor_contacto": "",
        "proveedor_telefono": "",
        "proveedor_email": "",
        "lugar_entrega": "",
        "fecha_entrega_acordada": "",
        "condiciones_pago": "",
        "moneda": "Bs.",
        "transporte_flete": "",
        "finalidad": "",
        "analista_comprador": "",
        "subtotal": 0.0,
        "alicuota_iva": 12.0,
        "monto_iva": 0.0,
        "monto_total": 0.0,
        "aprobado_por": "",
        "fecha_aprobacion": "",
        "firma_aprobado": False,
        "recibido_por": "",
        "fecha_recepcion": "",
        "firma_recibido": False,
        "notas_manuscritas": "",
        "observaciones": "",
        "items": [],
        "_continuation": {
            "spec_lines": [],
            "precio_unitario": 0.0,
            "monto_total": 0.0
        }
    }

    # --- Document Type ---
    if re.search(r'\bPedido\b', full_text) and not re.search(r'Orden\s+de\s+Compra', full_text, re.IGNORECASE):
        data["tipo_documento"] = "PEDIDO"

    # --- Page Numbers ---
    pag_m = re.search(r'PAG\.?\s*[:.]?\s*(\d+)\s*DE\s*[:.]?\s*(\d+)', full_text, re.IGNORECASE)
    if pag_m:
        p_act = int(pag_m.group(1))
        p_tot = int(pag_m.group(2))
        if p_tot > 25 and p_tot % 11 == 0 and (p_tot // 11) >= p_act:
            p_tot = p_tot // 11
        elif p_tot > 25:
            p_tot = int(str(p_tot)[0])
        data["pagina_actual"] = max(1, p_act)
        data["paginas_totales"] = max(data["pagina_actual"], p_tot)

    # --- Form Code ---
    form_m = re.search(r'\b(SU-[0-9A-Z]{2,4}\s*[(（]\d+[)）])', full_text, re.IGNORECASE)
    if form_m:
        data["codigo_formulario"] = form_m.group(1).replace(' ', '').replace('（', '(').replace('）', ')').upper()

    # --- Locate Key Regions ---
    mid_x = w * 0.45
    pedido_y = next((b["y"] for b in blocks if re.search(r'^Pedido$|^N[uú]m\.?\s*pedido', b["text"], re.IGNORECASE)), h * 0.25)
    empresa_block = next((b for b in blocks if re.search(r'^Empre[sa]a?$|^Enpreaa$', b["text"], re.IGNORECASE)), None)
    empresa_y = empresa_block["y"] if empresa_block else h * 0.27
    default_pos_y = h * 0.62 if empresa_block else h * 0.28
    pos_y = next(
        (b["y"] for b in blocks if b["y"] > h * 0.20 and re.search(r'^(?:Pos\.?s?|Poss\.?)\b|Material/Serv|Denominaci[oó]n', b["text"], re.IGNORECASE)),
        default_pos_y
    )

    # --- 1. Client (Header Zone) ---
    header_blocks = [b for b in blocks if b["y"] < max(pedido_y, empresa_y)]
    header_text = "\n".join(b["text"] for b in header_blocks)

    client_candidates = [
        ("BAUXILUM", "C.V.G. BAUXILUM C.A."),
        ("COMSIGUA", "COMSIGUA, C.A."),
        ("ORINOCO IRON", "ORINOCO IRON, S.C.S."),
        ("FERROVEN", "FERROVEN, S.A."),
        ("SIDOR", "SIDOR - C.V.G. SIDERURGICA DEL ORINOCO"),
        ("FERROMINERA", "C.V.G. FERROMINERA ORINOCO"),
        ("VENALUM", "C.V.G. VENALUM C.A."),
        ("ALCASA", "C.V.G. ALCASA C.A.")
    ]
    for key, full_name in client_candidates:
        if re.search(r'\b' + re.escape(key) + r'\b', full_text, re.IGNORECASE):
            data["cliente_nombre"] = full_name
            break

    if not data["cliente_nombre"]:
        for b in header_blocks[:8]:
            if any(k in b["text"].upper() for k in ["C.V.G", "C.A.", "S.A."]):
                data["cliente_nombre"] = b["text"]
                break

    c_rif_m = re.search(r'R\.?I\.?F\.?\s*[:.]?\s*([JjVvGgEe][\s.:-]?\d{8}[\s.:-]?\d)', header_text)
    if c_rif_m:
        data["cliente_rif"] = format_rif(c_rif_m.group(1))
    else:
        for b in header_blocks:
            rm = re.search(r'\b([JjVvGgEe][\s.:-]?\d{8}[\s.:-]?\d)\b', b["text"])
            if rm:
                data["cliente_rif"] = format_rif(rm.group(1))
                break

    addr_lines = []
    for r in group_rows(header_blocks, y_tol=14):
        t = r["text"]
        if any(k in t.upper() for k in ["AVENIDA", "AV ", "AV.", "AVFUERZAS", "FUERZAS", "EDIF", "PISO", "CHUAO", "ZONA IND", "PUERTO ORDAZ", "APARTADO", "CARACAS"]):
            cleaned = re.sub(r'\bCVG\s+BAUXILUM\b', '', t, flags=re.IGNORECASE)
            cleaned = re.sub(r'R\.?I\.?F\.?\s*[:.]?\s*[JVGE]-\d{8}-\d', '', cleaned, flags=re.IGNORECASE)
            cleaned = cleaned.strip(' ,')
            if cleaned:
                addr_lines.append(cleaned)
    if addr_lines:
        data["cliente_direccion_fiscal"] = normalize_text(", ".join(addr_lines))

    # --- 2. Right Column: Pedido Box ---
    right_rows = group_rows([b for b in blocks if b["x"] >= mid_x and pedido_y - 30 <= b["y"] < pos_y], y_tol=14)
    for idx, r in enumerate(right_rows):
        t = r["text"]

        od_m = re.search(r'(\d{8,12})\s*[/|-]+\s*(\d{1,2}[./-][\d-]{1,2}[./-]\d{2,4})', t)
        if od_m:
            if not data["numero_orden_compra"]:
                data["numero_orden_compra"] = clean_po_number(od_m.group(1))
            dt = clean_date(od_m.group(2).strip())
            if dt and not data["fecha_emision"]:
                data["fecha_emision"] = dt
            continue

        if re.search(r'N[uú]m\.?\s*pedido', t, re.IGNORECASE) and idx + 1 < len(right_rows):
            nxt = right_rows[idx + 1]["text"]
            num_m = re.search(r'(\d{8,12})', nxt)
            if num_m and not data["numero_orden_compra"]:
                data["numero_orden_compra"] = clean_po_number(num_m.group(1))
            dt_m = re.search(r'[/|-]+\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})', nxt)
            if dt_m and not data["fecha_emision"]:
                dt = clean_date(dt_m.group(1))
                if dt:
                    data["fecha_emision"] = dt
            continue

        ana_m = re.search(r'Anal[il]sta\s*[:.\uff1a]?\s*(.+)', t, re.IGNORECASE)
        if ana_m:
            dept = ana_m.group(1).strip()
            data["cliente_departamento"] = dept
            if idx + 1 < len(right_rows):
                nxt = right_rows[idx + 1]["text"].strip()
                if not re.search(r'Nuestro|Fax|Telef|@|Nuestra', nxt, re.IGNORECASE):
                    data["cliente_analista_compras"] = nxt
                    data["analista_comprador"] = nxt
            if not data["analista_comprador"]:
                data["analista_comprador"] = dept
            continue

        if re.search(r'Nuestro\s*n|fax|Telef', t, re.IGNORECASE):
            fax_m = re.search(r'fax\s*[:.\uff1a]?\s*([\d-]+)', t, re.IGNORECASE)
            tel_m = re.search(r'Tele[fl]\s*[:.\uff1a]?\s*([\d-]+)', t, re.IGNORECASE)
            if fax_m:
                data["cliente_fax"] = fax_m.group(1).strip()
            if tel_m:
                data["cliente_telefono"] = tel_m.group(1).strip()
            continue

        if '@' in t or ('BAUXILUM' in t.upper() and 'COM' in t.upper()):
            cleaned_t = clean_email(t)
            em_m = re.search(r'([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})', cleaned_t, re.IGNORECASE)
            if em_m:
                data["cliente_email"] = em_m.group(1).strip()
            continue

        if re.search(r'Nuestra\s+re[ft]', t, re.IGNORECASE):
            inline_ref = re.search(r'(\d{8,12})', t)
            if inline_ref:
                data["nuestra_referencia"] = inline_ref.group(1)
            elif idx + 1 < len(right_rows):
                nxt = right_rows[idx + 1]["text"].strip()
                nxt_ref = re.search(r'(\d{8,12}|VER\s+S/P)', nxt, re.IGNORECASE)
                if nxt_ref:
                    data["nuestra_referencia"] = nxt_ref.group(1).strip()
            continue

        if re.search(r'Su\s*responsa[bv]le', t, re.IGNORECASE) and idx + 1 < len(right_rows):
            nxt = right_rows[idx + 1]["text"].strip()
            if not re.search(r'Fecha|entrega', nxt, re.IGNORECASE):
                data["proveedor_responsable"] = nxt
            continue

        if re.search(r'Fecha\s*(?:de)?\s*entrega|Fechaideentrega', t, re.IGNORECASE):
            inline_dt = re.search(r'(\d{1,2}[./-]\d{1,2}[./-]?\d{2,8})', t)
            if inline_dt:
                dt = clean_date(inline_dt.group(1))
                if dt:
                    data["fecha_entrega_acordada"] = dt
            elif idx + 1 < len(right_rows):
                dt = clean_date(right_rows[idx + 1]["text"])
                if dt:
                    data["fecha_entrega_acordada"] = dt
            continue

    # --- 3. Left Column: Supplier & Delivery Box ---
    left_rows = group_rows([b for b in blocks if b["x"] < mid_x + 40 and empresa_y - 25 <= b["y"] < pos_y], y_tol=14)
    in_empresa = False
    in_entrega = False
    in_finalidad = False
    sup_addr_parts = []
    ent_parts = []
    fin_parts = []

    for idx, r in enumerate(left_rows):
        t = r["text"]
        if re.search(r'^(?:Empre[sa]a?|Enpreaa)$', t, re.IGNORECASE):
            in_empresa = True
            in_entrega = False
            in_finalidad = False
            continue

        if re.search(r'Sector\s*Aluminio|proveedor\s*en\s*el\s*Sector', t, re.IGNORECASE):
            in_empresa = False
            in_finalidad = False
            inline_cod = re.search(r'(\d{6,10})', t)
            if inline_cod:
                data["proveedor_codigo_sector"] = inline_cod.group(1)
            elif idx + 1 < len(left_rows):
                nxt_cod = re.search(r'(\d{6,10})', left_rows[idx + 1]["text"])
                if nxt_cod:
                    data["proveedor_codigo_sector"] = nxt_cod.group(1)
            continue

        if re.search(r'S[ií]rvase\s+Su[rm]+inistrar\s+a', t, re.IGNORECASE):
            in_empresa = False
            in_entrega = True
            in_finalidad = False
            continue

        if re.search(r'C[o0]nd\.?\s*Pag', t, re.IGNORECASE):
            in_entrega = False
            in_finalidad = False
            cond_val = re.sub(r'^C[o0]nd\.?\s*Pag[oeO0]?\s*[:.\uff1a]?\s*', '', t, flags=re.IGNORECASE).strip()
            cond_val = cond_val.replace('((', '(').replace('PACTURA', 'FACTURA').replace('FFACTURA', 'FACTURA')
            data["condiciones_pago"] = cond_val
            continue

        if re.search(r'\bMoneda\b', t, re.IGNORECASE):
            in_entrega = False
            in_finalidad = False
            if re.search(r'\b(USD|DOLARES|\$)\b', t, re.IGNORECASE):
                data["moneda"] = "USD"
            elif re.search(r'\bBs\.?\s*F\b', t, re.IGNORECASE):
                data["moneda"] = "Bs.F"
            else:
                data["moneda"] = "Bs."
            continue

        if re.search(r'^Finalid[ae]d\s*[:.\uff1a]?', t, re.IGNORECASE):
            in_entrega = False
            in_finalidad = True
            fin_val = re.sub(r'^Finalid[ae]d\s*[:.\uff1a]?\s*', '', t, flags=re.IGNORECASE).strip()
            if fin_val:
                fin_parts.append(fin_val)
            continue

        if in_finalidad:
            fin_parts.append(t)
            continue

        if in_empresa:
            if not data["proveedor_nombre"]:
                if re.search(r'CON[FPY]L|CONFLUVENSA', t, re.IGNORECASE):
                    data["proveedor_nombre"] = "CONFLUVENSA, S.A."
                else:
                    data["proveedor_nombre"] = t
                continue

            if re.search(r'Te[l1]f|Fax', t, re.IGNORECASE):
                tel_val = re.sub(r'^Te[l1]f\s*(?:y\s*Fax)?\s*[:.,\uff1a]?\s*', '', t, flags=re.IGNORECASE).strip(' ,')
                data["proveedor_telefono"] = tel_val
                data["proveedor_contacto"] = tel_val
                continue

            if re.search(r'\b(?:Rif|REL|Nit|NEE)\b', t, re.IGNORECASE):
                rif_m = re.search(r'(?:Rif|REL)\s*[:.\uff1a]?\s*([JjVvGgEe][\s.:-]?\d{8}[\s.:-]?\d)', t, re.IGNORECASE)
                if rif_m:
                    data["proveedor_rif"] = format_rif(rif_m.group(1))
                nit_m = re.search(r'(?:Nit|NEE)\s*[:.\uff1a]?\s*(\d{8,12})', t, re.IGNORECASE)
                if nit_m:
                    data["proveedor_nit"] = nit_m.group(1)
                continue

            if re.search(r'e-?mail|e-?naz', t, re.IGNORECASE) or '@' in t:
                cleaned_e = clean_email(re.sub(r'^e-?(?:mail|naz)\s*[:.;\uff1a]?\s*', '', t, flags=re.IGNORECASE))
                em_m = re.search(r'([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})', cleaned_e, re.IGNORECASE)
                if em_m:
                    data["proveedor_email"] = em_m.group(1).strip()
                continue

            sup_addr_parts.append(t)

        elif in_entrega:
            ent_parts.append(t)

    if sup_addr_parts:
        data["proveedor_direccion"] = normalize_text(", ".join(sup_addr_parts))
    if ent_parts:
        lugar = normalize_text(", ".join(ent_parts))
        data["lugar_entrega"] = lugar
        data["cliente_direccion_entrega"] = lugar
    if fin_parts:
        fin_str = normalize_text(" ".join(fin_parts))
        if len(fin_str) >= 3:
            data["finalidad"] = fin_str

    # Fallbacks if continuation page lacks Empresa block
    if not data["proveedor_nombre"]:
        if re.search(r'CON[FPY]L|CONFLUVENSA', full_text, re.IGNORECASE):
            data["proveedor_nombre"] = "CONFLUVENSA, S.A."
    if not data["numero_orden_compra"]:
        fallback_oc = re.search(r'(\d{8,12})\s*[/|-]+\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})', full_text)
        if fallback_oc:
            data["numero_orden_compra"] = clean_po_number(fallback_oc.group(1))
            dt = clean_date(fallback_oc.group(2))
            if dt and not data["fecha_emision"]:
                data["fecha_emision"] = dt
    if not data["numero_orden_compra"]:
        fallback_sap = re.search(r'\b(4500\d{6})\d*\b', full_text)
        if fallback_sap:
            data["numero_orden_compra"] = clean_po_number(fallback_sap.group(1))
    if not data["cliente_nombre"]:
        if "BAUXILUM" in data["cliente_email"].upper() or "BAUXILUM" in full_text.upper():
            data["cliente_nombre"] = "C.V.G. BAUXILUM C.A."

    # --- 4. Items & Totals Zone ---
    footer_y = next(
        (r["y"] for r in rows if r["y"] > pos_y and re.search(r'^(?:NOTA\s*N[O0]|Aprobado|Aprstado|Aprbbado|Apbbad|Aproado|Aprbedo|Aprbado|Recibido|Recipido|Rechotdo|SU-\d|PAG[:\d])', r["text"], re.IGNORECASE)),
        h
    )

    table_blocks = [b for b in blocks if pos_y <= b["y"] < footer_y]
    table_rows = group_rows(table_blocks, y_tol=22)
    items = []
    current_item = None
    spec_lines = []
    cont_spec_lines = []
    cont_precio = 0.0
    cont_total = 0.0

    def extract_bruto_amounts(row_idx, row_y):
        next_stop_y = min(footer_y, row_y + max(68, int(h * 0.02)))
        for nr in table_rows[row_idx + 1:]:
            if nr["y"] > row_y + 12 and (
                re.search(r'^(?:0\d{3,4})\b|Valor\s*neto|Precio\s*(?:efectiv|brut)', nr["text"], re.IGNORECASE)
            ):
                next_stop_y = min(next_stop_y, nr["y"] - 4)
                break
        num_blocks = []
        for nb in table_blocks:
            if nb["x"] >= w * 0.56 and (row_y - 25) <= nb["y"] < next_stop_y:
                for m_num in re.finditer(r'(\d[\d.,]*[.,]\d{2})', nb["text"]):
                    val = parse_ven_number(m_num.group(1))
                    if val > 0:
                        num_blocks.append((nb["x"] + m_num.start(), val))
        num_blocks.sort(key=lambda x: x[0])
        if len(num_blocks) >= 2:
            return num_blocks[0][1], num_blocks[-1][1]
        if len(num_blocks) == 1:
            bx, val = num_blocks[0]
            if bx < w * 0.80:
                return val, 0.0
            return 0.0, val
        return 0.0, 0.0

    def finalize_item(it, s_lines):
        parsed_specs = parse_item_specs(s_lines)
        it.update(parsed_specs)
        it["especificaciones_tecnicas"] = "\n".join(s_lines).strip()
        it["_spec_lines"] = list(s_lines)
        if it["precio_unitario"] == 0.0 and it["monto_total"] > 0.0 and it["cantidad"] > 0.0:
            it["precio_unitario"] = round(it["monto_total"] / it["cantidad"], 4)
        if it["monto_total"] == 0.0 and it["precio_unitario"] > 0.0 and it["cantidad"] > 0.0:
            it["monto_total"] = round(it["precio_unitario"] * it["cantidad"], 2)
        return it

    for r_idx, r in enumerate(table_rows):
        t = r["text"]
        if is_boilerplate_table_line(t):
            continue

        if re.search(r'Valor\s*neto\s*total\s*sin\s*IVA|Valormetor?totallsin', t, re.IGNORECASE):
            nums = re.findall(r'(\d[\d.,]*[.,]\d{2})', t)
            if nums:
                data["subtotal"] = parse_ven_number(nums[-1])
                data["monto_total"] = data["subtotal"]
            continue

        first_x = r["blocks"][0]["x"] if r["blocks"] else w
        left_blocks_item = [b for b in r["blocks"] if b["x"] < w * 0.56]
        left_item_text = " ".join(b["text"] for b in left_blocks_item).strip()

        raw_start = (
            re.match(r'^(0\d{3,4})\)?\s*(\d{6,12})?[:;]?\s*(.+)', left_item_text)
            if first_x < w * 0.35 else None
        )
        item_start = None
        if raw_start:
            pos_val = int(raw_start.group(1))
            has_mat_code = bool(raw_start.group(2))
            desc_cand = raw_start.group(3).strip()
            looks_like_date = bool(re.match(r'^[/.-]\s*(?:19|20)\d{2}\b', desc_cand))
            if not looks_like_date and (has_mat_code or (1 <= pos_val < 1000 and pos_val % 10 == 0)):
                item_start = raw_start

        if item_start:
            if current_item:
                items.append(finalize_item(current_item, spec_lines))
                spec_lines = []

            pos = item_start.group(1)
            cod = item_start.group(2) or ""
            desc = item_start.group(3).strip()

            current_item = {
                "posicion": int(pos),
                "codigo_material": cod,
                "denominacion": desc,
                "cantidad": 1.0,
                "unidad_medida": "c/u",
                "precio_unitario": 0.0,
                "monto_total": 0.0,
                "especificaciones_tecnicas": "",
                "_spec_lines": [],
                "_qty_found": False
            }

            # Check right-side blocks on the item_start row itself for Qty + Unit (e.g. "1.800 c/u", "60 lb")
            qty_blocks = [b for b in r["blocks"] if w * 0.45 <= b["x"] < w * 0.72]
            qty_str = " ".join(b["text"] for b in qty_blocks).strip()
            qu_m = re.match(r'^(\d[\d.,]*)\s*[-]?\s*([a-zA-Z/]+)$', qty_str)
            if qu_m:
                current_item["cantidad"] = parse_ven_number(qu_m.group(1)) or 1.0
                current_item["unidad_medida"] = clean_unit(qu_m.group(2))
                current_item["_qty_found"] = True

            # Check far-right columns on item_start row in case Precio/Unidad and Valor appear inline
            price_blocks = sorted(
                [b for b in r["blocks"] if b["x"] >= w * 0.70 and re.search(r'\d[\d.,]*[.,]\d{2}', b["text"])],
                key=lambda x: x["x"]
            )
            if price_blocks:
                p_vals = [parse_ven_number(m.group(1)) for pb in price_blocks for m in re.finditer(r'(\d[\d.,]*[.,]\d{2})', pb["text"])]
                p_vals = [v for v in p_vals if v > 0]
                if len(p_vals) >= 2:
                    current_item["precio_unitario"] = p_vals[0]
                    current_item["monto_total"] = p_vals[-1]
            continue

        # Rows inside current_item OR top continuation before first item
        right_blocks = [b for b in r["blocks"] if b["x"] >= mid_x]
        left_blocks = [b for b in r["blocks"] if b["x"] < w * 0.62]
        left_text = " ".join(b["text"] for b in left_blocks).strip()

        if re.search(r'Precio\s*brut', t, re.IGNORECASE):
            pu_val, tot_val = extract_bruto_amounts(r_idx, r["y"])
            if current_item:
                if pu_val > 0:
                    current_item["precio_unitario"] = pu_val
                if tot_val > 0:
                    current_item["monto_total"] = tot_val
            else:
                if pu_val > 0:
                    cont_precio = pu_val
                if tot_val > 0:
                    cont_total = tot_val
            continue

        if re.search(r'Valor\s*neto\s*posici|Precio\s*efectiv', t, re.IGNORECASE):
            _, tot_val = extract_bruto_amounts(r_idx, r["y"])
            if tot_val > 0:
                if current_item and current_item["monto_total"] == 0.0:
                    current_item["monto_total"] = tot_val
                elif not current_item and cont_total == 0.0:
                    cont_total = tot_val
            continue

        if re.search(r'^Porte\s*abso', t, re.IGNORECASE):
            continue

        if current_item:
            if not current_item["_qty_found"]:
                qty_blocks = [b for b in right_blocks if b["x"] < w * 0.72]
                qty_str = " ".join(b["text"] for b in qty_blocks).strip()
                qu_m = re.match(r'^(\d[\d.,]*)\s*[-]?\s*([a-zA-Z/]+)$', qty_str)
                if qu_m:
                    current_item["cantidad"] = parse_ven_number(qu_m.group(1)) or 1.0
                    current_item["unidad_medida"] = clean_unit(qu_m.group(2))
                    current_item["_qty_found"] = True
                    if not left_text:
                        continue

            if left_text:
                # Ignore stray standalone number blocks captured from tilted right columns
                if re.match(r'^\d[\d.,]*[.,]\d{2}$', left_text):
                    continue
                spec_lines.append(left_text)
        else:
            if left_text and not re.match(r'^\d[\d.,]*[.,]\d{2}$', left_text):
                cont_spec_lines.append(left_text)

    if current_item:
        items.append(finalize_item(current_item, spec_lines))

    if items:
        data["items"] = items
        if data["subtotal"] == 0.0:
            calc_sub = sum(it["monto_total"] for it in items)
            if calc_sub > 0:
                data["subtotal"] = calc_sub
                data["monto_total"] = calc_sub
        elif len(items) == 1 and items[0]["monto_total"] == 0.0 and data["subtotal"] > 0.0:
            items[0]["monto_total"] = data["subtotal"]
            if items[0]["precio_unitario"] == 0.0 and items[0]["cantidad"] > 0.0:
                items[0]["precio_unitario"] = round(items[0]["monto_total"] / items[0]["cantidad"], 4)

    data["_continuation"] = {
        "spec_lines": cont_spec_lines,
        "precio_unitario": cont_precio,
        "monto_total": cont_total
    }

    # --- 5. Footer: Notes & Signatures ---
    footer_rows = group_rows([b for b in blocks if b["y"] >= footer_y], y_tol=18)
    nota_lines = []
    for r in footer_rows:
        t = r["text"]
        if re.search(r'^NOTA\s*N[O0]|^CVG\s+BAUXILUM|^DOS\s+POR|^UN\s+MAXIMO|^UNILATERALMENTE|^EL\s+PROVEEDOR|^LAS\s+ENTREGAS|^AVDA\.|^FORMAN\s+PARTE|^SE\s+DEBE|^FIANZA|^ESTABLECIDO|^IMPORTANTE:|^SIGUIENTES\s+SOLVENCIAS|^MUNICIPAL', t, re.IGNORECASE):
            nota_lines.append(t)

        if any(b["x"] < mid_x for b in r["blocks"]):
            dt_m = re.search(r'\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b', t)
            if dt_m and not data["fecha_aprobacion"]:
                dt = clean_date(dt_m.group(1))
                if dt:
                    data["fecha_aprobacion"] = dt
                    data["firma_aprobado"] = True

            nom_m = re.search(r'Nombre\s*[:.\uff1a]?\s*([A-Za-zÁÉÍÓÚÑáéíóúñ.\s]{3,})', t, re.IGNORECASE)
            if nom_m and not data["aprobado_por"]:
                cand = nom_m.group(1).strip()
                if not re.search(r'Recib|Rectb|Rech|Aprob|Fecha|Nombre', cand, re.IGNORECASE):
                    data["aprobado_por"] = cand
                    data["firma_aprobado"] = True

    if nota_lines:
        data["observaciones"] = "\n".join(nota_lines).strip()

    return {
        "success": True,
        "datos": data,
        "lineas_detectadas": len(ocr_result)
    }


def strip_internal_keys(data):
    data.pop("_continuation", None)
    for it in data.get("items", []):
        it.pop("_spec_lines", None)
        it.pop("_qty_found", None)
    return data


def merge_page_results(page_data_list, total_lines=0):
    if not page_data_list:
        return {"success": False, "error": "No se pudo extraer información de ninguna página"}

    merged_data = None
    for page_data in page_data_list:
        if not isinstance(page_data, dict):
            continue

        if merged_data is None:
            merged_data = page_data
            if merged_data.get("paginas_totales", 1) < len(page_data_list):
                merged_data["paginas_totales"] = len(page_data_list)
            merged_data["pagina_actual"] = 1
        else:
            for key in [
                "numero_orden_compra", "fecha_emision", "nuestra_referencia", "codigo_formulario",
                "cliente_nombre", "cliente_rif", "cliente_nit", "cliente_direccion_fiscal",
                "cliente_direccion_entrega", "cliente_analista_compras", "cliente_departamento",
                "cliente_telefono", "cliente_fax", "cliente_email",
                "proveedor_nombre", "proveedor_rif", "proveedor_nit", "proveedor_codigo_sector",
                "proveedor_direccion", "proveedor_responsable", "proveedor_contacto",
                "proveedor_telefono", "proveedor_email",
                "lugar_entrega", "fecha_entrega_acordada", "condiciones_pago", "moneda",
                "transporte_flete", "finalidad", "analista_comprador",
                "aprobado_por", "fecha_aprobacion", "recibido_por", "fecha_recepcion"
            ]:
                if not merged_data.get(key) and page_data.get(key):
                    merged_data[key] = page_data[key]

            if page_data.get("firma_aprobado"):
                merged_data["firma_aprobado"] = True

            if page_data.get("observaciones"):
                if merged_data.get("observaciones"):
                    merged_data["observaciones"] += "\n" + page_data["observaciones"]
                else:
                    merged_data["observaciones"] = page_data["observaciones"]

            # Merge continuation block from top of this page into the last item of previous page
            cont = page_data.get("_continuation", {})
            if merged_data.get("items") and (cont.get("spec_lines") or cont.get("precio_unitario") or cont.get("monto_total")):
                last_item = merged_data["items"][-1]
                if cont.get("spec_lines"):
                    combined_lines = last_item.get("_spec_lines", []) + cont["spec_lines"]
                    parsed = parse_item_specs(combined_lines)
                    last_item.update(parsed)
                    last_item["_spec_lines"] = combined_lines
                    last_item["especificaciones_tecnicas"] = "\n".join(combined_lines).strip()
                if cont.get("precio_unitario") and last_item.get("precio_unitario", 0) == 0:
                    last_item["precio_unitario"] = cont["precio_unitario"]
                if cont.get("monto_total") and last_item.get("monto_total", 0) == 0:
                    last_item["monto_total"] = cont["monto_total"]
                if last_item.get("precio_unitario", 0) == 0 and last_item.get("monto_total", 0) > 0 and last_item.get("cantidad", 0) > 0:
                    last_item["precio_unitario"] = round(last_item["monto_total"] / last_item["cantidad"], 4)
                if last_item.get("monto_total", 0) == 0 and last_item.get("precio_unitario", 0) > 0 and last_item.get("cantidad", 0) > 0:
                    last_item["monto_total"] = round(last_item["precio_unitario"] * last_item["cantidad"], 2)

            existing_positions = {it.get("posicion") for it in merged_data.get("items", []) if it.get("posicion")}
            for it in page_data.get("items", []):
                pos = it.get("posicion")
                if pos and pos in existing_positions:
                    continue
                merged_data["items"].append(it)
                if pos:
                    existing_positions.add(pos)

            if page_data.get("subtotal") and page_data["subtotal"] > 0:
                merged_data["subtotal"] = page_data["subtotal"]
                merged_data["monto_total"] = page_data["monto_total"]
                merged_data["monto_iva"] = page_data["monto_iva"]

            if page_data.get("paginas_totales", 1) > merged_data.get("paginas_totales", 1):
                merged_data["paginas_totales"] = page_data["paginas_totales"]

    if merged_data is None:
        return {"success": False, "error": "No se pudo extraer información de ninguna página"}

    if len(merged_data.get("items", [])) == 1:
        only_it = merged_data["items"][0]
        if only_it.get("monto_total", 0) == 0 and merged_data.get("subtotal", 0) > 0:
            only_it["monto_total"] = merged_data["subtotal"]
            if only_it.get("precio_unitario", 0) == 0 and only_it.get("cantidad", 0) > 0:
                only_it["precio_unitario"] = round(only_it["monto_total"] / only_it["cantidad"], 4)

    if not merged_data.get("cliente_nombre") and "BAUXILUM" in (merged_data.get("cliente_email", "") + " " + merged_data.get("observaciones", "")).upper():
        merged_data["cliente_nombre"] = "C.V.G. BAUXILUM C.A."

    merged_data["paginas_totales"] = max(int(merged_data.get("paginas_totales", 1) or 1), len(page_data_list))
    strip_internal_keys(merged_data)
    return {
        "success": True,
        "datos": merged_data,
        "paginas_procesadas": len(page_data_list),
        "lineas_detectadas": total_lines
    }


def extract_multiple_pages(image_paths):
    if not image_paths:
        return {"success": False, "error": "No se proporcionaron imágenes"}

    pages = []
    total_lines = 0
    for path in image_paths:
        res = extract_po_data(path)
        if res.get("success") and res.get("datos"):
            pages.append(res["datos"])
            total_lines += res.get("lineas_detectadas", 0)

    return merge_page_results(pages, total_lines=total_lines)


def scan_pages_individually(image_paths):
    results = []
    for path in image_paths:
        res = extract_po_data(path)
        results.append({
            "path": path,
            "success": bool(res.get("success")),
            "error": res.get("error"),
            "lineas_detectadas": res.get("lineas_detectadas", 0),
            "datos": res.get("datos", {})
        })
    return {"success": True, "pages": results}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Uso: python paddle_extractor.py [--scan-pages|--merge-json] <rutas...>"}))
        sys.exit(1)

    mode = sys.argv[1]
    if mode == "--scan-pages":
        res = scan_pages_individually(sys.argv[2:])
    elif mode == "--merge-json":
        payload_src = sys.argv[2] if len(sys.argv) > 2 else "-"
        raw_txt = sys.stdin.read() if payload_src == "-" else open(payload_src, "r", encoding="utf-8").read()
        groups = json.loads(raw_txt)
        merged_groups = [merge_page_results(g) for g in groups]
        res = {"success": True, "ordenes": merged_groups}
    else:
        img_paths = sys.argv[1:]
        if len(img_paths) == 1:
            res = extract_po_data(img_paths[0])
            if res.get("success") and res.get("datos"):
                strip_internal_keys(res["datos"])
        else:
            res = extract_multiple_pages(img_paths)

    print(json.dumps(res, ensure_ascii=False, indent=2))
