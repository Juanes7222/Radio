import { DATA_POLICY_UPDATED_AT, PRIVACY_RETENTION } from '@radio/types';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  lists?: string[];
  after?: string[];
}

export interface LegalDocument {
  slug: string;
  title: string;
  updatedAt: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_CONTACT = {
  brand: 'La Voz de la Verdad',
  entity: 'Iglesia Cristiana del Movimiento Misionero Mundial',
  nit: '830052488-4',
  address: 'Carrera 7 #13-35, Cartago, Valle del Cauca, Colombia',
  email: 'lavozdelaverdad2008@gmail.com',
} as const;

const updatedAt = DATA_POLICY_UPDATED_AT;
const { submissionsDays, diagnosticsDays, inactiveInstallationDays } = PRIVACY_RETENTION;
const controller = `${LEGAL_CONTACT.entity}, NIT ${LEGAL_CONTACT.nit}, con domicilio en ${LEGAL_CONTACT.address}`;
const rightsContact = `Para ejercer tus derechos, escribe al equipo de la emisora en ${LEGAL_CONTACT.email}. Usa este canal privado para solicitudes que incluyan datos personales.`;
const deletionLink = '[Eliminar un envío](/info/data-treatment#eliminar-datos)';
const treatmentLink = '[Política de Tratamiento de Datos Personales](/info/data-treatment)';

export const PRIVACY_DOC: LegalDocument = {
  slug: 'privacy',
  title: 'Política de Privacidad',
  updatedAt,
  intro: 'Esta política explica cómo La Voz de la Verdad trata tus datos en el sitio web, la aplicación móvil y el servicio de radio.',
  sections: [
    {
      heading: 'Quién trata tus datos',
      paragraphs: [`El responsable es ${controller}. Consulta la ${treatmentLink} para conocer tus derechos y el procedimiento para ejercerlos.`],
    },
    {
      heading: 'Lo que compartes con la emisora',
      paragraphs: ['Los formularios son privados. El personal autorizado de la emisora lee los mensajes para gestionarlos y responder cuando corresponde. Los formularios requieren que confirmes que tienes 18 años o más y que autorizas el tratamiento antes de enviar.'],
      lists: [
        'Oración. Guardamos el texto, el nombre si lo indicas, el estado y la respuesta. En la app, un identificador vincula el envío con tu historial y permite registrar si abriste la respuesta. Compartir datos propios de salud o creencias es facultativo y exige una autorización adicional.',
        'Opiniones. Guardamos la categoría, el mensaje y el nombre, correo o teléfono si decides compartirlos. Usamos el contacto únicamente para responder a tu mensaje. Evita incluir datos sensibles o que identifiquen a otras personas.',
        'Autorización y eliminación. Guardamos la versión del aviso, la fecha de aceptación y, en las peticiones, si otorgaste la autorización adicional. Te mostramos un código privado para borrar el envío y guardamos solo su huella de verificación.',
      ],
    },
    {
      heading: 'Opciones de la app móvil',
      paragraphs: ['Puedes escuchar la radio sin cuenta. Los diagnósticos y los avisos remotos vienen desactivados. Se administran por separado en Emisora, Privacidad y datos y requieren una confirmación de mayoría de edad.'],
      lists: [
        'Diagnósticos. Si los activas, recibimos hasta una apertura por día con el identificador de instalación, la plataforma y la versión. Versiones anteriores también pueden enviar categorías predefinidas de fallos, cuyos recuentos se guardan sin el identificador de instalación.',
        'Informes de fallos. Puedes revisar y autorizar cada envío por separado tras un fallo de JavaScript. El informe incluye la categoría, la plataforma, la versión, la compilación o actualización y, si están disponibles, posiciones numéricas en el código. También enviamos un código aleatorio para evitar contar dos veces un reintento. Los informes se agrupan sin identificador de instalación ni texto del error. Si la app puede guardar un borrador tras un fallo, lo ofrece al volver a abrirla y lo descarta si han pasado más de 24 horas.',
        'Avisos remotos. Si los activas y das permiso en el sistema, usamos el token de notificaciones, las suscripciones, la plataforma, la versión y la última actividad registrada. Podemos estimar ciudad, región o país a partir de la IP o del proveedor de red y usar la zona para avisos personalizados dentro y fuera de la app. El equipo autorizado puede ajustar la zona desde el panel. El registro actual no guarda la IP en la ficha de la instalación.',
      ],
    },
    {
      heading: 'Conexiones, streaming y proveedores',
      paragraphs: [
        'El servidor, el proxy y la plataforma de streaming reciben datos técnicos de conexión, como la IP, para servir el audio, operar y proteger el servicio. Los informes históricos propios de audiencia se construyen con recuentos. Según la configuración del streaming, el personal autorizado puede consultar datos técnicos de oyentes conectados.',
        'Usamos AzuraCast para el streaming, los servicios de Google para autenticación administrativa y Firebase Cloud Messaging para avisos remotos. El proveedor de correo puede enviar al equipo un aviso de que hay una petición nueva. Los avisos nuevos por correo omiten su nombre y texto. Los respaldos pueden guardarse en un proveedor de almacenamiento, como Cloudflare R2, cuando esa opción está habilitada. Algunos proveedores pueden tratar datos fuera de Colombia.',
        'Google Play y, cuando corresponda, App Store distribuyen la app. Expo EAS puede servir actualizaciones y recibir los datos técnicos necesarios para entregarlas. Al abrir un enlace externo o activar el reproductor de Facebook, el proveedor puede recibir tu IP y datos del navegador según sus propias políticas.',
        'El panel web está reservado al equipo autorizado. Para autenticar al personal utiliza datos de la cuenta de Google, como nombre, correo y foto. Las funciones de locución pueden usar el micrófono del personal con el permiso del navegador.',
      ],
    },
    {
      heading: 'Conservación y eliminación',
      paragraphs: [
        `La base activa elimina las peticiones y opiniones transcurridos ${submissionsDays} días desde el envío y los registros de diagnóstico transcurridos ${diagnosticsDays} días. Los contadores de fallos se conservan ${diagnosticsDays} días desde la última ocurrencia. El registro de la instalación se elimina tras ${inactiveInstallationDays} días de inactividad si ya no tiene peticiones vinculadas. La limpieza se ejecuta diariamente.`,
        `Puedes usar el código privado en ${deletionLink}. En Privacidad y datos, también puedes borrar los datos vinculados a esta instalación y los borradores locales. Usa el código de cada opinión o envío web para borrarlos de forma individual. Al desactivar los diagnósticos se borra su actividad vinculada y al desactivar los avisos remotos se retiran del registro el token, las suscripciones sincronizadas y la zona. Si estás sin conexión, la revocación se reintenta al volver a abrir la app.`,
        'Las copias de seguridad anteriores conservan los datos hasta su rotación. Cuando se restaura sobre una base existente, el sistema usa la base activa como referencia para evitar reintroducir datos eliminados. Los correos de peticiones antiguas pueden conservar copias enviadas antes de este cambio. Puedes solicitar su revisión al equipo de privacidad. Borrar la app elimina datos del dispositivo según el sistema operativo, mientras que las solicitudes al servidor usan los controles descritos aquí.',
      ],
    },
    {
      heading: 'Menores y consultas',
      paragraphs: [
        'La escucha y la programación están disponibles para todas las edades. Los formularios y las opciones remotas de datos están reservados a mayores de edad. Si tienes conocimiento de que recibimos información personal de un menor, comunícate con el equipo por el canal privado de atención.',
        rightsContact,
        `Consulta la ${treatmentLink} para solicitar acceso, corrección, supresión, revocación o prueba de la autorización.`,
      ],
    },
  ],
};

export const DATA_TREATMENT_DOC: LegalDocument = {
  slug: 'data-treatment',
  title: 'Política de Tratamiento de Datos Personales',
  updatedAt,
  intro: 'Esta política describe las finalidades, autorizaciones y procedimientos de La Voz de la Verdad conforme a la Ley 1581 de 2012 y el Decreto 1074 de 2015 de Colombia.',
  sections: [
    {
      heading: 'Responsable y atención',
      paragraphs: [`El responsable es ${controller}. El equipo de La Voz de la Verdad recibe las solicitudes de protección de datos en ${LEGAL_CONTACT.email}.`],
    },
    {
      heading: 'Datos y finalidades',
      paragraphs: ['Tratamos los datos según la función que uses.'],
      lists: [
        'Peticiones de oración. El texto y el nombre opcional permiten gestionar y responder la petición. En móvil se vincula la instalación para mostrar su historial, estado, respuesta y lectura.',
        'Opiniones. La categoría y el mensaje permiten atender comentarios y consultas. El nombre y el contacto son opcionales y sirven para responder.',
        'Datos de la instalación. El identificador y su credencial permiten mantener el historial y verificar el control de la instalación. Al activar diagnósticos, registramos el día de apertura, la plataforma y la versión. Versiones anteriores también pueden enviar categorías de fallos. Al activar avisos remotos, tratamos el token, suscripciones, última actividad y zona aproximada para enviar y segmentar avisos.',
        'Informes de fallos. Usamos la categoría, plataforma, versión, compilación o actualización y las posiciones disponibles en el código para investigar errores. Un código aleatorio evita contar los reintentos dos veces. El equipo autorizado ve los informes agrupados, sin identificador de instalación.',
        'Conexión y seguridad. El servidor, el proxy y el streaming reciben datos técnicos de conexión y pueden registrar IP para operar y proteger el servicio. El panel administrativo trata datos de las cuentas de su personal para controlar el acceso.',
      ],
    },
    {
      heading: 'Autorización, datos sensibles y menores',
      paragraphs: [
        'Antes de guardar un formulario, verificamos su aceptación explícita y la declaración de mayoría de edad. Guardamos fecha y versión del aviso. Los diagnósticos y los avisos remotos se autorizan por separado desde Privacidad y datos, donde también puedes revocarlos. Cada informe de fallo requiere tu autorización y confirmación de mayoría de edad al enviarlo.',
        'Una petición puede revelar datos sensibles, como información de salud o convicciones religiosas. Compartirlos es facultativo. Si decides incluir datos sensibles tuyos, marca la casilla adicional para autorizar expresamente su uso en la gestión de esa petición. La atención de una petición puede realizarse sin esos datos. Evita identificar a terceros y reserva los datos sensibles para el formulario de oración.',
        'Los formularios y el envío opcional de datos de la app están reservados a personas de 18 años o más. Si recibimos información personal de un menor, el equipo revisará su supresión y las medidas que correspondan al interés superior del menor. El representante puede comunicarse con el equipo por el canal privado.',
      ],
    },
    {
      heading: 'Proveedores y acceso',
      paragraphs: [
        'El personal autorizado accede a los formularios desde el panel. El correo de aviso de una petición nueva omite su contenido y nombre. Los proveedores de streaming, alojamiento, correo, notificaciones y respaldos pueden procesar datos necesarios para sus servicios, también fuera de Colombia según el proveedor y su configuración.',
        'Quienes tratan datos por cuenta de la emisora actúan como encargados. Los servicios externos que abras, como la transmisión de Facebook, tratan los datos que reciben según sus políticas. La emisora puede atender requerimientos de autoridades competentes conforme a la ley.',
      ],
    },
    {
      heading: 'Vigencia de las bases y conservación',
      paragraphs: [
        `La vigencia de cada registro se cuenta desde su envío o actividad. Las peticiones y las opiniones se eliminan de la base activa después de ${submissionsDays} días. El diagnóstico se purga a los ${diagnosticsDays} días de la apertura o de la última ocurrencia del grupo de fallos. El registro de instalación se elimina después de ${inactiveInstallationDays} días de inactividad cuando ya no tiene peticiones vinculadas. La limpieza se ejecuta diariamente.`,
        'Los plazos de los registros técnicos dependen de la rotación del servidor, proxy o streaming. Una copia de seguridad previa puede conservar datos hasta su rotación. Los correos históricos enviados antes de esta actualización pueden requerir una revisión por separado. Las solicitudes por obligaciones legales se atienden conforme al plazo aplicable.',
      ],
    },
    {
      heading: 'Tus derechos y cómo ejercerlos',
      paragraphs: [
        'Puedes conocer, acceder gratuitamente, actualizar y rectificar tus datos, pedir prueba de la autorización y conocer el uso que se les ha dado. También puedes revocar tu autorización, solicitar la supresión en los casos previstos por la ley y presentar una queja ante la Superintendencia de Industria y Comercio después de agotar la consulta o el reclamo ante el responsable o encargado.',
        `Para borrar un envío de la base activa, guarda su código privado y usa ${deletionLink}. Desde Privacidad y datos puedes eliminar los datos de la instalación móvil y sus borradores. Para solicitudes sin código, datos previos o registros en otros sistemas, escribe al equipo para que verifique la titularidad y la información que puede localizar.`,
        rightsContact,
        'Indica el derecho que quieres ejercer, el envío o evento al que se refiere y un medio para responderte. El equipo puede pedir la información indispensable para verificar tu titularidad o representación. Evita reenviar el texto sensible de una petición o compartir públicamente tu código.',
        'Las consultas se atienden en hasta 10 días hábiles desde su recepción. Si hace falta una prórroga, se informa el motivo y la fecha, con hasta 5 días hábiles adicionales. Los reclamos se atienden en hasta 15 días hábiles desde el día siguiente al recibo, con hasta 8 adicionales cuando se informa la demora. Si falta información, se solicita dentro de 5 días hábiles. Si transcurren 2 meses sin completarla desde el requerimiento, el reclamo se entiende desistido.',
      ],
    },
    {
      heading: 'Vigencia de la política y cambios',
      paragraphs: [
        `Esta versión rige desde el ${updatedAt}. Los cambios sustanciales se comunicarán oportunamente a las personas afectadas. Si cambia la finalidad del tratamiento de los datos sujetos a autorización, se solicitará una nueva autorización.`,
      ],
    },
  ],
};

export const TERMS_DOC: LegalDocument = {
  slug: 'terms',
  title: 'Términos y Condiciones de Uso',
  updatedAt,
  intro: 'Estos términos regulan el uso de la web, la app móvil y el reproductor de La Voz de la Verdad.',
  sections: [
    {
      heading: 'Servicio',
      paragraphs: [
        'La emisora ofrece de forma gratuita transmisión de audio, programación, contenido bíblico, peticiones de oración, solicitudes de canciones y comunicación con la emisora. Puedes escuchar la radio sin crear una cuenta.',
        `El tratamiento de datos se explica en la [Política de Privacidad](/info/privacy) y en la ${treatmentLink}. Las funciones que requieren autorización la solicitan al activarlas o antes de enviar el formulario.`,
      ],
    },
    {
      heading: 'Peticiones, opiniones y canciones',
      paragraphs: [
        'Las peticiones y opiniones son privadas y sus formularios están reservados a personas mayores de edad. El equipo autorizado revisa los mensajes y puede responder si el canal lo permite. Comparte únicamente datos propios necesarios. Para datos sensibles propios de una petición usa la autorización opcional.',
        'La emisora puede rechazar o retirar mensajes abusivos, ilegales o que expongan datos de terceros. Los formularios se revisan según la disponibilidad del equipo. Si necesitas atención inmediata, recurre al servicio de emergencias de tu zona. Las solicitudes de canciones están sujetas a disponibilidad y programación.',
      ],
    },
    {
      heading: 'Uso aceptable y propiedad intelectual',
      paragraphs: [
        'Usa el servicio sin suplantar a otras personas, saturar la emisión, interferir con la plataforma ni intentar entrar al panel sin autorización.',
        'El contenido, los nombres y los logotipos pertenecen a sus respectivos titulares. El acceso permite la escucha y consulta personal según los derechos aplicables. Para reutilizar o redistribuir contenido, obtén el permiso que corresponda. Si eres titular de derechos y quieres informar de un uso, escribe al correo de la emisora e identifica el material y su ubicación.',
      ],
    },
    {
      heading: 'Disponibilidad y responsabilidad',
      paragraphs: [
        'La transmisión depende de la conexión y de los servidores. Puede interrumpirse por mantenimiento, problemas técnicos o cambios de programación. Podemos ajustar el servicio y suspender el acceso por abuso.',
        'En la medida permitida por la ley, la emisora limita su responsabilidad por interrupciones, pérdidas de datos y usos indebidos de terceros. Los derechos legales aplicables se mantienen. Informaremos de los cambios relevantes a través de los canales de la emisora.',
      ],
    },
    {
      heading: 'Ley aplicable y contacto',
      paragraphs: [`Estos términos se rigen por las leyes de Colombia. Para consultas o reclamaciones escribe a ${LEGAL_CONTACT.email}.`],
    },
  ],
};

export const COOKIES_DOC: LegalDocument = {
  slug: 'cookies',
  title: 'Política de Cookies y Almacenamiento Local',
  updatedAt,
  intro: 'Esta política explica qué guarda el sitio web o la app en tu dispositivo y cómo puedes controlarlo.',
  sections: [
    {
      heading: 'Sitio web',
      paragraphs: [
        'Las cookies guardan información en el navegador. El sitio usa también almacenamiento local, almacenamiento de sesión y la caché de la aplicación web. Estos mecanismos mantienen preferencias de volumen y calidad, favoritos, avisos vistos, la opción de instalación y recursos de carga.',
        'El panel administrativo guarda datos de sesión y puede guardar preferencias de interfaz. Firebase Authentication puede usar almacenamiento del navegador para la autenticación. El reproductor incrustado de Facebook se carga al activarlo. Facebook puede usar cookies y datos técnicos de tu navegador según su política.',
      ],
    },
    {
      heading: 'Aplicación móvil',
      paragraphs: [
        'La app guarda localmente preferencias de lectura y escucha, favoritos, alarmas, avisos, temporizador, programas seleccionados y cachés de contenido. Si usas funciones que requieren identificación, guarda el identificador y la credencial de instalación. También conserva el estado de tus autorizaciones, el token tras activar avisos remotos y el día del último reporte de diagnóstico cuando corresponde.',
        'Opiniones guarda en el dispositivo un borrador con el texto y los datos de contacto que escribas, incluso antes del envío. El borrador se elimina al confirmar el envío o al usar la eliminación de datos de la instalación. La pantalla de oración puede recuperar y retirar un borrador local guardado por una versión anterior.',
      ],
    },
    {
      heading: 'Cómo borrar o cambiar el almacenamiento',
      paragraphs: [
        'En la web puedes borrar las cookies, los datos del sitio y la caché desde tu navegador. En la app puedes controlar los diagnósticos y los avisos remotos desde Privacidad y datos. Eliminar los datos de la instalación en esa pantalla retira su credencial y los borradores, además de los datos vinculados en la base activa. Para restablecer otras preferencias, usa los ajustes de almacenamiento del dispositivo.',
        `Para borrar un formulario ya enviado, usa su código en ${deletionLink}. Para conocer el procedimiento y qué ocurre con las copias, consulta la ${treatmentLink}.`,
      ],
    },
  ],
};

export const LEGAL_DOCS = [PRIVACY_DOC, DATA_TREATMENT_DOC, TERMS_DOC, COOKIES_DOC] as const;
