"""
Extracción de campos de comprobantes escaneados (con letra manuscrita)
usando la API de Gemini (Google AI Studio, nivel gratuito).

Uso:
    python extraer_campos_gemini.py DOCUMENTOS                 # prueba: 5 primeras páginas por PDF
    python extraer_campos_gemini.py DOCUMENTOS --max 0         # todas las páginas
    python extraer_campos_gemini.py DOCUMENTOS --modelo gemini-2.5-flash-lite

Requisitos:
    pip install google-genai pymupdf
    Clave gratuita en https://aistudio.google.com/apikey
      PowerShell:  $env:GEMINI_API_KEY="tu_clave"

Salida:
    extracciones_gemini.jsonl -> una línea JSON por página.
    Si el script se interrumpe (por ejemplo, al agotar el cupo diario),
    al volver a ejecutarlo se REANUDA: omite las páginas ya procesadas.
"""
import argparse
import json
import os
import re
import time
from pathlib import Path

import pymupdf

MODELO_POR_DEFECTO = "gemini-2.5-flash"  # comprueba en AI Studio qué modelos tienen cupo gratuito
DPI = 150
SALIDA = "extracciones_gemini.jsonl"

PROMPT = """Esta imagen es una página escaneada del archivo de Mamusa Industrial, una empresa venezolana que vende empaquetaduras, juntas, mangas filtrantes y otros materiales industriales. Puede ser un documento propio (comprobante de pedido, cotización, factura, nota de entrega) o un documento de un cliente (orden de compra, pedido), con partes impresas y, a veces, partes escritas a mano. La página puede estar girada.

Extrae los datos y responde SOLO con un objeto JSON válido con exactamente esta estructura:

{
  "tipo_documento": "comprobante_pedido | orden_compra | cotizacion | solicitud_cotizacion | factura | nota_entrega | autorizacion_salida | condiciones_generales | otro",
  "numero_documento": "",
  "fecha": "",
  "empresa_propia": "",
  "rif_empresa_propia": "",
  "cliente": "",
  "rif_cliente": "",
  "direccion_cliente": "",
  "vendedor": "",
  "comprador": "",
  "pagina_actual": "",
  "paginas_totales": "",
  "items": [
    {"cantidad": "", "unidad": "", "descripcion": "", "codigo_interno": "", "codigo_cliente": "", "precio": "", "descuento": "", "neto": "", "total": ""}
  ],
  "entregas_parciales": [
    {"cantidad": "", "factura": "", "fecha": ""}
  ],
  "subtotal": "",
  "alicuota_iva": "",
  "iva": "",
  "total": "",
  "moneda": "",
  "forma_pago": "",
  "terminos_pago": "",
  "orden_compra": "",
  "fecha_entrega": "",
  "transporte": "",
  "observaciones": "",
  "notas_manuscritas": "",
  "orientacion": "normal | girada_90 | girada_180 | girada_270",
  "legibilidad": "alta | media | baja",
  "campos_dudosos": []
}

Reglas:
- Si un campo no aparece o no se puede leer, usa null. No inventes datos.
- Mamusa Industrial y otras empresas relacionadas (Confluvensa, también llamada Control de Fluidos Múltiples de Venezuela; Filvensa; Manufacturas Múltiples Industriales) emiten documentos propios. "empresa_propia" es la que emite o vende en el documento. "cliente" es la OTRA empresa: la que compra, emite la orden de compra o recibe la mercancía. En una orden de compra de un cliente, el membrete es del cliente y las empresas de Mamusa aparecen como proveedor.
- Copia los RIF tal como se leen (formato J-12345678-9).
- "numero_documento" es el número del propio documento. En una orden de compra es el número de la orden y se copia también en "orden_compra". En un comprobante de pedido de Mamusa, "orden_compra" es el número de O/C del cliente escrito en el pie del formulario.
- "pagina_actual" y "paginas_totales" salen de textos como Pág. 1 de 3. Si no aparecen, null.
- Copia las cifras tal como se leen, con su formato original. Anota la alícuota del IVA si aparece (por ejemplo 12 o 7, sin el símbolo %), porque puede variar entre documentos. "moneda" es lo que indique el documento (Bs, Bs.F, VEF, VEB...).
- Cada línea de la tabla va en su propia fila de "items", alineando cantidad, descripción, precio y total de la MISMA línea. Si hay un código interno de Mamusa (por ejemplo MM-4070) va en "codigo_interno"; si el cliente usa su propio código, va en "codigo_cliente".
- Si hay anotaciones a mano de entregas parciales (cantidad entregada, número de factura, fecha), ponlas en "entregas_parciales".
- Cualquier otra anotación a mano fuera de los campos del formulario va en "notas_manuscritas".
- Si dudas de una cifra o de una palabra, inclúyela igualmente y añade el nombre del campo a "campos_dudosos".
- Si la página son solo cláusulas o condiciones generales, usa tipo "condiciones_generales" y deja el resto en null. Si está en blanco o es una portada, usa "otro"."""


# ---------- utilidades ----------

def pagina_a_jpeg(pagina):
    return pagina.get_pixmap(dpi=DPI).tobytes("jpeg", jpg_quality=85)


def extraer_json(texto):
    texto = re.sub(r"^```(?:json)?|```$", "", texto.strip(), flags=re.MULTILINE).strip()
    inicio, fin = texto.find("{"), texto.rfind("}")
    return json.loads(texto[inicio : fin + 1])


def a_numero(valor):
    """Convierte '18.587,52', '154,370,000.00' o '4476,0' a float. Devuelve None si no se puede."""
    if valor is None:
        return None
    s = re.sub(r"[^\d.,]", "", str(valor))
    if not s:
        return None
    if "." in s and "," in s:
        if s.rfind(",") > s.rfind("."):      # formato 1.234,56
            s = s.replace(".", "").replace(",", ".")
        else:                                # formato 1,234.56
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    elif "." in s and re.fullmatch(r"\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")  # punto como separador de miles
    try:
        return float(s)
    except ValueError:
        return None


def validar(datos):
    """Comprobaciones aritméticas. Devuelve una lista de avisos (vacía si todo cuadra)."""
    avisos = []
    items = [i for i in (datos.get("items") or []) if isinstance(i, dict)]
    totales = [t for t in (a_numero(i.get("total")) for i in items) if t is not None]
    subtotal = a_numero(datos.get("subtotal"))
    iva = a_numero(datos.get("iva"))
    total = a_numero(datos.get("total"))
    alicuota = a_numero(datos.get("alicuota_iva"))

    def tol(base):
        return max(0.02, abs(base or 0) * 0.00005)

    if totales and subtotal is not None and abs(sum(totales) - subtotal) > tol(subtotal):
        avisos.append(f"La suma de los ítems ({sum(totales):.2f}) no coincide con el subtotal ({subtotal:.2f})")

    if subtotal is not None and iva is not None and alicuota:
        tasa = alicuota / 100 if alicuota > 1 else alicuota
        if abs(subtotal * tasa - iva) > tol(iva):
            avisos.append(f"El IVA ({iva:.2f}) no corresponde a la alícuota indicada ({alicuota:g}%) sobre el subtotal ({subtotal:.2f})")

    if subtotal is not None and iva is not None and total is not None and abs(subtotal + iva - total) > tol(total):
        avisos.append(f"Subtotal + IVA ({subtotal + iva:.2f}) no coincide con el total ({total:.2f})")

    for n, i in enumerate(items, 1):
        c, p, t = a_numero(i.get("cantidad")), a_numero(i.get("precio")), a_numero(i.get("total"))
        if None not in (c, p, t) and abs(c * p - t) > tol(t):
            avisos.append(f"Línea {n}: cantidad × precio ({c * p:.2f}) no coincide con el total ({t:.2f})")
    return avisos


def ya_procesadas():
    hechas = set()
    if Path(SALIDA).exists():
        with open(SALIDA, encoding="utf-8") as f:
            for linea in f:
                try:
                    r = json.loads(linea)
                except json.JSONDecodeError:
                    continue
                if "datos" in r:
                    hechas.add((r["archivo"], r["pagina"]))
    return hechas


# ---------- llamada a Gemini ----------

def procesar_pagina(cliente, tipos, modelo, pagina, reintentos=5):
    contenido = [
        tipos.Part.from_bytes(data=pagina_a_jpeg(pagina), mime_type="image/jpeg"),
        PROMPT,
    ]
    config = tipos.GenerateContentConfig(
        response_mime_type="application/json",
        temperature=0,
    )
    for intento in range(reintentos):
        try:
            respuesta = cliente.models.generate_content(
                model=modelo, contents=contenido, config=config
            )
            return extraer_json(respuesta.text)
        except Exception as e:
            texto = str(e)
            temporal = (
                "429" in texto or "RESOURCE_EXHAUSTED" in texto
                or "503" in texto or "UNAVAILABLE" in texto
            )
            if temporal and intento < reintentos - 1:
                espera = 20 * (2 ** intento)
                print(f"   error temporal del servicio; reintentando en {espera}s...")
                time.sleep(espera)
                continue
            raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("carpeta")
    parser.add_argument("--max", type=int, default=5, help="páginas por PDF (0 = todas)")
    parser.add_argument("--modelo", default=MODELO_POR_DEFECTO)
    parser.add_argument("--pausa", type=float, default=4.0, help="segundos entre peticiones")
    args = parser.parse_args()

    clave = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not clave:
        print("Falta la clave. En PowerShell: $env:GEMINI_API_KEY=\"tu_clave\"")
        return

    from google import genai
    from google.genai import types

    cliente = genai.Client(api_key=clave)
    pdfs = sorted(Path(args.carpeta).glob("*.pdf"))
    if not pdfs:
        print("No se encontraron PDFs.")
        return

    hechas = ya_procesadas()
    if hechas:
        print(f"Reanudando: {len(hechas)} páginas ya procesadas se omiten.\n")

    with open(SALIDA, "a", encoding="utf-8") as salida:
        for pdf in pdfs:
            doc = pymupdf.open(pdf)
            total = len(doc) if args.max == 0 else min(args.max, len(doc))
            for i in range(total):
                if (pdf.name, i + 1) in hechas:
                    continue
                registro = {"archivo": pdf.name, "pagina": i + 1, "modelo": args.modelo}
                try:
                    datos = procesar_pagina(cliente, types, args.modelo, doc[i])
                    registro["datos"] = datos
                    registro["avisos_validacion"] = validar(datos)
                    marca = "REVISAR" if registro["avisos_validacion"] else "OK"
                    print(f"{pdf.name} p.{i + 1}: {marca} ({datos.get('tipo_documento')}, "
                          f"nº {datos.get('numero_documento')})")
                    for aviso in registro["avisos_validacion"]:
                        print(f"   ! {aviso}")
                except Exception as e:
                    registro["error"] = str(e)
                    print(f"{pdf.name} p.{i + 1}: ERROR -> {e}")
                    if "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e):
                        salida.write(json.dumps(registro, ensure_ascii=False) + "\n")
                        print("\nCupo agotado. Vuelve a ejecutar más tarde: el script continuará donde se quedó.")
                        return
                salida.write(json.dumps(registro, ensure_ascii=False) + "\n")
                salida.flush()
                time.sleep(args.pausa)

    print(f"\nListo. Revisa '{SALIDA}'.")


if __name__ == "__main__":
    main()
