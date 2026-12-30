# DIRECTV Uruguay EPG

Proyecto independiente para generar la guía XMLTV de DIRECTV Uruguay.

## Fuente
- Guía oficial: https://www.directv.com.uy/guia/guia.aspx
- Endpoint de programación: `https://www.directv.com.uy/guia/guia.aspx/GetProgramming`
- Identificadores XMLTV: `directv.uy.*`
- Zona horaria de origen: America/Montevideo (UTC-03:00).
- Salida XMLTV: UTC (`+0000`), para que el reproductor adapte los horarios a su zona.

## Archivos publicados
- `epg.xml`
- `epg.xml.gz`
- `validation.json`

## Actualización
GitHub Actions actualiza la guía cada tres horas y permite ejecución manual. La publicación se realiza en la rama `gh-pages`.

Este repositorio es independiente. No modifica `ottlat/dtv.pe` ni otros proyectos.
