/* ============================================================================
   UI string dictionary: PURE module (no Astro imports), EN-canonical.

   EVERY guest-facing micro-string lives here in BOTH languages. Longer prose
   that an editor might tweak (FAQ answers, event bodies) lives in content
   collections; this holds the page furniture + section copy.

   Placeholders {couple}, {first}, {second}, {venue}, {area}, {city} and
   {weddingDate} are filled from src/config/wedding.ts, so no string here names the
   couple or the venue directly.

   The `_enforceParity` guard makes a missing pt-BR key a compile error; the
   parity script (scripts/i18n-parity.mjs) also fails the build on drift.
   PT-BR runs ~15-30% longer, so layouts must flex.
   ============================================================================ */

import { DEFAULT_LOCALE, type Locale } from './config';
import { fillConfigVars } from './fill';

export const ui = {
  en: {
    // nav
    'nav.story': 'Our Story',
    'nav.details': 'Details',
    'nav.schedule': 'Schedule',
    'nav.rsvp': 'RSVP',
    'nav.gallery': 'Gallery',
    'nav.city': 'Around Town',
    'nav.travel': 'Travel',
    'nav.faq': 'FAQ',
    'nav.gifts': 'Gifts',
    'nav.menu': 'Menu',
    'nav.back': 'Back to home',

    // hero
    'hero.eyebrow': 'Save the Date',
    'hero.and': 'and',
    'hero.loc': '{area} · {city}',
    'hero.rsvp': 'RSVP',
    'hero.details': 'The Details',

    // countdown
    'cd.title': 'Counting down to the big day',
    'cd.days': 'Days',
    'cd.hours': 'Hours',
    'cd.minutes': 'Minutes',
    'cd.seconds': 'Seconds',

    // our story (invented demo copy)
    'story.eyebrow': 'How we met',
    'story.h': 'Our Story',
    'story.p1': 'We met in a community garden, arguing politely over the last packet of sunflower seeds. {second} won. {first} got the phone number.',
    'story.p2': 'Two seasons of trading seedlings later, {first} asked {second} to help build a greenhouse in the backyard. It took the whole summer, and it still leaks when it rains.',
    'story.p3': 'So we picked a wedding venue made of glass that, we are told, does not leak. Come and help us test it.',

    // details
    'det.eyebrow': 'The Celebration',
    'det.h': '{venue}',
    'det.lead': 'The ceremony is on the lawn, then dinner and dancing move inside the glasshouse. Saturday, September 18, 2027.',
    'det.c1k': 'Ceremony',
    'det.c1v': '4:45 PM',
    'det.c1d': 'In the garden. Please arrive a little early to find your seat.',
    'det.c2k': 'Reception',
    'det.c2v': 'Until 11 PM',
    'det.c2d': 'Dinner, toasts and dancing in the glasshouse.',
    'det.c3k': 'Dress code',
    'det.c3v': 'Garden formal',
    'det.c3d': 'Bright colors welcome. Bring a layer for the sea breeze.',
    'det.addr': '{venue} · {area} · {city}',

    // schedule
    'sch.eyebrow': 'The Weekend',
    'sch.title': 'Schedule of Events',
    'sch.lead': 'A long weekend of celebrating. Your personal RSVP link shows the events you are invited to; the color tags below say who each one is for.',
    'sch.all': 'All guests',
    'sch.selected': 'Selected guests',
    'sch.family': 'Close family only',
    'sch.everyone': 'Everyone welcome',

    // rsvp
    'rsvp.eyebrow': 'Will you join us?',
    'rsvp.h': 'RSVP',
    'rsvp.lead': 'Every invitation comes with a personal RSVP link. It shows just the events you are invited to, and you can change your answers any time.',
    'rsvp.open': 'Open my RSVP',
    'rsvp.soon': 'Opening soon',
    'rsvp.soonLead': 'RSVPs are not open yet. We will send everyone a personal RSVP link soon.',

    // gallery (placeholders only in this demo)
    'gal.eyebrow': 'Moments',
    'gal.h': 'Photo Gallery',
    'gal.lead': 'Photos to come. These tiles are placeholders until the couple add their own.',
    'gal.soon': 'Photo placeholder',
    'gal.ours': 'Captured by us',
    'gal.guests': 'Shared by our guests',
    'gal.shareCta': 'Share your photos',
    'gal.viewAll': 'See the full gallery',
    'gal.expand': 'View photo larger',
    'gal.close': 'Close',
    'gal.title': 'Gallery · {couple}',
    'gal.metaDesc': 'Photos from {couple}.',

    // share (photo upload page furniture; the uploader itself is the island)
    'share.eyebrow': 'Share a photo',
    'share.h': 'Got a great photo of us?',
    'share.lead': 'We would love to see the day through your eyes. Upload your favorite photos and we will add them to the gallery.',
    'share.title': 'Share a photo · {couple}',
    'share.metaDesc': 'Share your favorite photos of {couple}.',

    // around town (an invented city)
    'city.eyebrow': 'Our City',
    'city.h': 'Things to Do in {city}',
    'city.lead': 'Come early, stay late. Here is where we would send our favorite people while you are in town.',
    'city.1t': 'The Seawall Walk',
    'city.1d': 'Four flat miles from the harbor to the lighthouse. Go at sunset.',
    'city.2t': 'Harbor Hill Market',
    'city.2d': 'Saturday stalls, fresh bread and the best coffee on the coast.',
    'city.3t': 'North Beach',
    'city.3d': 'Wide sand, cold water and a kite festival most weekends.',
    'city.4t': 'The Ferry Loop',
    'city.4d': 'A one-hour loop around the bay islands. Sit on the top deck.',

    // travel (generic; edit for your own city)
    'trv.eyebrow': 'Getting There',
    'trv.h': 'Travel & Stay',
    'trv.lead': 'Everything you need to plan the trip. Reach out if you would like a hand with anything.',
    'trv.1t': 'Flights',
    'trv.1d': 'Fly into the regional airport, about 40 minutes by car from {area}. Routes and times change, so check current options when you book.',
    'trv.2t': 'Where to stay',
    'trv.2d': '{area} has small inns within walking distance of the venue; the harbor district has larger hotels about 15 minutes away.',
    'trv.3t': 'Getting around',
    'trv.3d': 'The venue has free parking, and the harbor ferry runs every half hour until midnight.',
    'trv.4t': 'What to pack',
    'trv.4d': 'Mid-September on the coast is mild by day and cool at night. Bring a layer and shoes you can dance in.',

    // gifts
    'gift.eyebrow': 'Your Presence',
    'gift.h': 'Gifts',
    'gift.lead': 'Your presence is the greatest gift we could ask for. If you would like to give something more, a registry link will appear here.',
    'gift.btn': 'Gift registry ↗',

    // faq section header (items live in the faq collection)
    'faq.eyebrow': 'Good to Know',
    'faq.h': 'FAQ',

    // footer
    'foot.playlist': 'Our Playlist ↗',

    // meta
    'meta.title': '{couple} · {city} · {weddingDate}',
    'meta.desc': '{couple} are getting married in {city} on September 18, 2027. RSVP, schedule and travel tips.',

    // language toggle + a11y
    'lang.label': 'Language',
    'common.viewMap': 'View on map',
    'common.detailsToFollow': 'Details to follow',
    'common.skipToContent': 'Skip to content',
  },

  'pt-BR': {
    // nav
    'nav.story': 'Nossa História',
    'nav.details': 'Detalhes',
    'nav.schedule': 'Programação',
    'nav.rsvp': 'Confirmar',
    'nav.gallery': 'Galeria',
    'nav.city': 'Pela Cidade',
    'nav.travel': 'Viagem',
    'nav.faq': 'Dúvidas',
    'nav.gifts': 'Presentes',
    'nav.menu': 'Menu',
    'nav.back': 'Voltar ao início',

    // hero
    'hero.eyebrow': 'Reserve a Data',
    'hero.and': 'e',
    'hero.loc': '{area} · {city}',
    'hero.rsvp': 'Confirmar Presença',
    'hero.details': 'Os Detalhes',

    // countdown
    'cd.title': 'Contagem regressiva para o grande dia',
    'cd.days': 'Dias',
    'cd.hours': 'Horas',
    'cd.minutes': 'Minutos',
    'cd.seconds': 'Segundos',

    // nossa história
    'story.eyebrow': 'Como nos conhecemos',
    'story.h': 'Nossa História',
    'story.p1': 'A gente se conheceu numa horta comunitária, discutindo educadamente pelo último pacote de sementes de girassol. {second} ganhou. {first} ficou com o telefone.',
    'story.p2': 'Duas estações trocando mudas depois, {first} pediu ajuda a {second} para construir uma estufa no quintal. Levou o verão inteiro, e ela ainda goteja quando chove.',
    'story.p3': 'Então escolhemos um lugar de vidro para casar que, dizem, não goteja. Venha nos ajudar a testar.',

    // detalhes
    'det.eyebrow': 'A Celebração',
    'det.h': '{venue}',
    'det.lead': 'A cerimônia é no gramado; depois, jantar e dança dentro da estufa. Sábado, 18 de setembro de 2027.',
    'det.c1k': 'Cerimônia',
    'det.c1v': '16h45',
    'det.c1d': 'No jardim. Chegue um pouco antes para se acomodar.',
    'det.c2k': 'Recepção',
    'det.c2v': 'Até 23h',
    'det.c2d': 'Jantar, brindes e dança na estufa.',
    'det.c3k': 'Traje',
    'det.c3v': 'Social de jardim',
    'det.c3d': 'Cores vivas são bem-vindas. Traga um casaquinho para a brisa do mar.',
    'det.addr': '{venue} · {area} · {city}',

    // programação
    'sch.eyebrow': 'O Fim de Semana',
    'sch.title': 'Programação',
    'sch.lead': 'Um fim de semana inteiro de comemorações. Seu link pessoal mostra os eventos para os quais você foi convidado; as etiquetas coloridas abaixo dizem para quem é cada um.',
    'sch.all': 'Todos os convidados',
    'sch.selected': 'Convidados selecionados',
    'sch.family': 'Apenas família próxima',
    'sch.everyone': 'Todos são bem-vindos',

    // confirmação
    'rsvp.eyebrow': 'Você vem?',
    'rsvp.h': 'Confirme sua Presença',
    'rsvp.lead': 'Cada convite vem com um link pessoal de confirmação. Ele mostra só os eventos para os quais você foi convidado, e você pode mudar suas respostas quando quiser.',
    'rsvp.open': 'Abrir minha confirmação',
    'rsvp.soon': 'Em breve',
    'rsvp.soonLead': 'As confirmações ainda não estão abertas. Em breve enviaremos um link pessoal para todos.',

    // galeria
    'gal.eyebrow': 'Momentos',
    'gal.h': 'Galeria de Fotos',
    'gal.lead': 'Fotos em breve. Estes quadros são provisórios até o casal adicionar as suas.',
    'gal.soon': 'Foto provisória',
    'gal.ours': 'Registradas por nós',
    'gal.guests': 'Compartilhadas pelos convidados',
    'gal.shareCta': 'Compartilhe suas fotos',
    'gal.viewAll': 'Ver a galeria completa',
    'gal.expand': 'Ver foto maior',
    'gal.close': 'Fechar',
    'gal.title': 'Galeria · {couple}',
    'gal.metaDesc': 'Fotos de {couple}.',

    // compartilhar
    'share.eyebrow': 'Compartilhe uma foto',
    'share.h': 'Tem uma foto boa da gente?',
    'share.lead': 'Adoraríamos ver o dia pelos seus olhos. Envie suas fotos favoritas que adicionamos à galeria.',
    'share.title': 'Compartilhe uma foto · {couple}',
    'share.metaDesc': 'Compartilhe suas fotos favoritas de {couple}.',

    // pela cidade
    'city.eyebrow': 'Nossa Cidade',
    'city.h': 'O que fazer em {city}',
    'city.lead': 'Chegue cedo, fique até tarde. Aqui vão os lugares para onde mandaríamos nossas pessoas favoritas.',
    'city.1t': 'A Caminhada da Orla',
    'city.1d': 'Seis quilômetros planos do porto até o farol. Vá no pôr do sol.',
    'city.2t': 'Feira de Harbor Hill',
    'city.2d': 'Barracas aos sábados, pão fresco e o melhor café do litoral.',
    'city.3t': 'Praia Norte',
    'city.3d': 'Areia larga, água gelada e festival de pipas quase todo fim de semana.',
    'city.4t': 'A Volta de Balsa',
    'city.4d': 'Uma volta de uma hora pelas ilhas da baía. Sente no deque de cima.',

    // viagem
    'trv.eyebrow': 'Como Chegar',
    'trv.h': 'Viagem e Hospedagem',
    'trv.lead': 'Tudo o que você precisa para planejar a viagem. Fale com a gente se quiser ajuda com qualquer coisa.',
    'trv.1t': 'Voos',
    'trv.1d': 'Voe para o aeroporto regional, a cerca de 40 minutos de carro de {area}. Rotas e horários mudam, então confira as opções atuais ao reservar.',
    'trv.2t': 'Onde ficar',
    'trv.2d': '{area} tem pousadas pequenas a uma caminhada do espaço; a região do porto tem hotéis maiores a uns 15 minutos.',
    'trv.3t': 'Como se locomover',
    'trv.3d': 'O local tem estacionamento gratuito, e a balsa do porto sai a cada meia hora até meia-noite.',
    'trv.4t': 'O que levar na mala',
    'trv.4d': 'Meados de setembro no litoral é ameno de dia e fresco à noite. Leve um casaco e sapatos para dançar.',

    // presentes
    'gift.eyebrow': 'Sua Presença',
    'gift.h': 'Presentes',
    'gift.lead': 'Sua presença é o maior presente que poderíamos pedir. Se quiser presentear com algo a mais, o link da lista vai aparecer aqui.',
    'gift.btn': 'Lista de presentes ↗',

    // dúvidas
    'faq.eyebrow': 'Bom Saber',
    'faq.h': 'Dúvidas',

    // rodapé
    'foot.playlist': 'Nossa Playlist ↗',

    // meta
    'meta.title': '{couple} · {city} · {weddingDate}',
    'meta.desc': '{couple} vão se casar em {city} em 18 de setembro de 2027. Confirme presença, veja a programação e dicas de viagem.',

    // idioma + acessibilidade
    'lang.label': 'Idioma',
    'common.viewMap': 'Ver no mapa',
    'common.detailsToFollow': 'Em breve mais detalhes',
    'common.skipToContent': 'Pular para o conteúdo',
  },
} as const;

export type UIKey = keyof (typeof ui)['en'];

// Compile-time parity guard: pt-BR must satisfy the EN key set.
// (Runtime/CI guard lives in scripts/i18n-parity.mjs.)
const _enforceParity: Record<Locale, Record<UIKey, string>> = ui;
void _enforceParity;

/** `const t = useTranslations(locale); t('nav.rsvp')`. Falls back to EN and
 *  fills the config placeholders ({couple}, {venue} ...). */
export function useTranslations(locale: Locale) {
  return function t(key: UIKey): string {
    const table = ui[locale] as Record<UIKey, string>;
    return fillConfigVars(table[key] ?? ui[DEFAULT_LOCALE][key]);
  };
}
