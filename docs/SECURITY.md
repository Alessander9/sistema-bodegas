# Política de Seguridad y Privacidad — Mi Bodega

## 1. Modelo de Amenazas y Privacidad Local

- **Datos de Clientes y Deudas**: Los nombres, números de celular y saldos pendientes de los clientes fiados se almacenan **únicamente en la base de datos local SQLite** del dispositivo.
- **Sin Telemetría de Terceros**: No se envían identificadores personales, historiales de compra ni registros financieros a servicios externos sin configuración explícita del bodeguero.
- **Acceso por Cámara y Permisos**: El permiso de cámara (`expo-camera`) se utiliza exclusivamente para el escáner de códigos de barras en tiempo de ejecución. No se almacena ni transmite ningún fotograma capturado.
- **Apertura de WhatsApp**: Los recordatorios de cobro se comunican mediante URLs seguras `https://wa.me/51...` procesadas por el sistema operativo, o mediante el portapapeles local cuando no existe número válido.

## 2. Integridad de Datos

- **Protección contra Inyecciones SQL**: Todas las consultas a la base de datos utilizan parámetros enlazados (`?`), bloqueando cualquier intento de inyección en campos de búsqueda o nombres de productos.
- **CHECK Constraints**: La base de datos rechaza automáticamente tipos de pago no autorizados, estados inconsistentes y operaciones no permitidas a nivel de motor SQLite.
