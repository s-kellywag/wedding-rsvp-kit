/* ============================================================================
   RSVP string dictionary: PURE module (no Astro imports), EN-canonical.

   Kept SEPARATE from src/i18n/ui.ts so the RSVP flow can be edited without
   touching the site furniture. Mirrors ui.ts's pattern exactly: an `as const`
   table keyed by locale, a key type derived from EN, a compile-time parity
   guard, and a `useRsvpTranslations` factory. EVERY RSVP label, validation
   message and confirmation lives here in BOTH languages.

   Placeholders {couple}, {first}, {second}, {venue}, {area}, {city}, {email}
   are filled from src/config/wedding.ts. {name}, {date}, {n}, {total} and
   {event} are filled at runtime by the form.
   ============================================================================ */

import { DEFAULT_LOCALE, type Locale } from './config';
import { fillConfigVars } from './fill';

export const rsvp = {
  en: {
    // page shell
    'page.title': 'RSVP · {couple}',
    'page.metaDesc': "RSVP to {couple}'s wedding in {city}.",
    'page.eyebrow': 'Are you coming?',
    'page.heading': 'RSVP',
    'page.greeting': 'Hi {name} — so glad you can join us!',
    // The greeting leads, so this is one short line. The deadline lives in the
    // pill beneath it, so it is not repeated here.
    'page.lead':
      'Let us know which events you can make. You can change your answers any time.',
    'page.closedLead':
      "RSVPs aren't open just yet. We'll send everyone a personal RSVP link soon. Thanks for your patience!",
    'page.deadline': 'Please lock in your RSVP by {date}',
    'page.deadlinePlaceholder': 'Please reply soon — date to follow.',

    // states
    'state.loading': 'Loading your invitation…',
    // Each of these three states carries a display-face heading above its body
    // copy, with a small typographic badge.
    'state.noTokenHeading': 'Need your personal link',
    /* Names both channels and offers a one-tap way to ask for the link, which
       matters because the homepage button lands here with no token. */
    'state.noToken':
      "Your RSVP opens from the personal link we sent you — check your messages or your email and tap it, and you'll come straight back here.",
    'state.noTokenAsk': 'Ask us for your link',
    // "Email me my link": the address is looked up in the guest list and the
    // link is sent THERE — never shown here — so this can't be used to find out
    // who's invited. The confirmation is deliberately the same either way.
    'link.label': 'Or have your link emailed to you',
    'link.placeholder': 'you@example.com',
    'link.send': 'Email me my link',
    'link.sending': 'Sending…',
    'link.sent':
      "If that address is on our guest list, your link is on its way — check your inbox, and your spam folder just in case.",
    'link.failed': "That didn't go through. Please try again, or message us below.",
    'link.needEmail': 'Please enter your email address.',
    'help.linkRequestHref': 'mailto:{email}?subject=Could%20you%20send%20me%20my%20RSVP%20link%3F',
    'state.invalidHeading': 'Link not found',
    'state.invalidToken':
      "We couldn't find an invitation for this link. It may be out of date.",
    'state.backendDownHeading': 'Back in a moment',
    'state.retry': 'Try again',
    'state.backendDown':
      "Our RSVP form is briefly unavailable. Please try again in a little while, or message us (below) and we'll sort it out.",

    // events (labels for the per-event yes/no)
    'event.beachPicnic': 'Welcome Bonfire',
    'event.rehearsalDinner': 'Rehearsal Dinner',
    'event.ceremonyReception': 'Wedding — ceremony & reception',
    'event.dayAfterBrunch': 'Farewell breakfast',
    'event.willYouAttend': 'Will you be there?',
    'event.dateUnknown': 'Date to follow',
    // When and where, per event.
    'event.beachPicnicWhen': '7 pm',
    'event.beachPicnicWhere': 'North Beach, {city}',
    'event.rehearsalDinnerWhen': '7:30 pm',
    'event.rehearsalDinnerWhere': 'The Boathouse, {area}',
    'event.ceremonyReceptionWhen': '4:45 pm',
    'event.ceremonyReceptionWhere': '{venue}, {area}',
    'event.dayAfterBrunchWhen': '9:30 am',
    'event.dayAfterBrunchWhere': 'Harbor Hill Market',
    // A line from the couple on each event's screen. Empty hides the paragraph.
    'event.beachPicnicNote':
      'Welcome to {city}! Kick off the weekend around a fire on the sand, with chowder, s\'mores and a sweater.',
    'event.rehearsalDinnerNote':
      'Family and the wedding party, join us for a relaxed dinner by the water.',
    'event.ceremonyReceptionNote': 'Dress code: garden formal. Bright colors welcome.',
    'event.dayAfterBrunchNote':
      'Coffee, pastries and one last walk through the market before everyone heads home.',
    'event.yes': 'Yes, count me in',
    'event.no': "No, I can't make it",

    // companions
    'companions.heading': 'Your party',
    'companions.plusOneLabel': 'Your +1',
    'companions.plusOneName': "Your +1's name",
    'companions.plusOnePlaceholder': 'Full name',
    'companions.bringPlusOne': 'I am bringing a +1',
    'companions.childrenLabel': 'Children',
    'companions.childCount': 'How many children are coming?',
    'companions.childName': "Child's name",
    'companions.childNamePlaceholder': "Child's name (optional)",
    'companions.childAge': 'Age',
    'companions.childAgePlaceholder': 'Age in years',
    'companions.none': 'None',

    // extra fields
    'field.dietary': 'Dietary needs',
    'field.dietaryHelp': 'Allergies, vegetarian, vegan, anything we should know.',
    'field.dietaryPlaceholder': 'e.g. vegetarian, nut allergy',
    'field.song': 'Song request',
    'field.songHelp': 'A track that will get you on the dance floor.',
    'field.songPlaceholder': 'Artist — song',
    'field.notes': 'Anything else?',
    'field.notesPlaceholder': 'A note for us',

    // language
    'lang.label': 'Language',

    // stepper: one question per screen. These are the controls that move
    // between them, plus the review screen that closes it out.
    'step.of': 'Step {n} of {total}',
    'step.next': 'Next',
    'step.back': 'Back',
    'step.detailsHeading': 'A few last things',
    'step.reviewHeading': 'Ready to send?',
    'step.reviewLead': 'Have a quick look, then send it to us.',
    'step.change': 'Change',
    'step.editAnswers': 'Change my answers',
    'step.notAnswered': 'Not answered yet',
    'step.justYou': 'Just you',
    'step.nothingAdded': 'Nothing added',

    // submit + results
    'submit.button': 'Send RSVP',
    'submit.sending': 'Sending…',
    // Shown after a few seconds of sending, so a guest who sees nothing happening
    // does not press the button again.
    'submit.slow': "Still sending — this can take a few seconds. Please don't close this page.",
    // On the review screen when the guest list already holds their answers, so
    // "Update RSVP" can't be mistaken for "not sent yet".
    'review.alreadySaved':
      'Your RSVP is saved. You can change your answers here any time — sending again just updates it.',
    // Shown to EVERY guest on the review screen, not only solo ones: a guest
    // allowed a +1 but no children (or the reverse) needs it just as much.
    'review.partyPolicy':
      'Plus-ones and children are only invited when included in this RSVP form. Please feel free to reach out if you would like to discuss an exception.',
    'submit.update': 'Update RSVP',
    'submit.success': 'Thank you — your RSVP is in!',
    'submit.successEdit':
      'Saved. You can reopen this link to change your answers any time before the deadline.',
    'submit.declinedHeading': 'Thanks for letting us know',
    'submit.declinedAll':
      "We'll miss you — but we understand. You can change your mind any time before the deadline.",
    'submit.error':
      'Something went wrong saving your RSVP. Please try again, or message us (below).',
    // Used ONLY when we genuinely don't know: the reply was lost, and asking the
    // guest list afterward didn't settle it either. Never claim it failed.
    'submit.unsure':
      "We didn't hear back, so we can't tell whether your RSVP saved. Please reopen your personal link in a few minutes to check — or message us (below) and we'll confirm it for you.",
    'submit.clamped':
      'A small note: we adjusted your party size to match your invitation. If that looks wrong, please message us.',

    // validation
    'valid.eventRequired': 'Please answer yes or no for each event.',
    // Screen-reader message for an unanswered event; it names the event.
    'valid.eventRequiredNamed': '{event}: please answer yes or no.',
    'valid.plusOneNameRequired': "Please add your +1's name (or untick the +1 box).",
    'valid.childAgeRequired': "Please give each child's age in years (0–17).",

    // "this isn't me" path
    'help.heading': "This isn't me / wrong household?",
    'help.body':
      "If this invitation isn't yours, please don't fill it in — just message us and we'll send the right link.",
    'help.contact': 'Email us',
    // A mailto: link to the couple's address in the config, with the subject
    // prefilled so a guest doesn't have to explain why they're writing.
    'help.contactHref': 'mailto:{email}?subject=A%20question%20about%20our%20RSVP',

    // privacy
    'privacy.note':
      'We only use this information for the wedding. Your details stay private to us.',

    // share-your-photos CTA (token-aware; lives on /rsvp so every personal link carries it)
    'share.heading': 'Share your photos with us 📸',
    'share.body':
      'Got favorite photos of us? Add them to the gallery — it only takes a few seconds.',
    'share.bodyClosed':
      "RSVPs open soon — but you can already add your favorite photos of us to the gallery while you're here.",
    'share.button': 'Share your photos',
  },

  'pt-BR': {
    // page shell
    'page.title': 'Confirmar Presença · {couple}',
    'page.metaDesc': 'Confirme sua presença no casamento de {couple} em {city}.',
    'page.eyebrow': 'Você vem?',
    'page.heading': 'Confirme sua Presença',
    'page.greeting': 'Oi {name} — que alegria ter você com a gente!',
    'page.lead':
      'Conte para a gente de quais eventos você consegue participar. Você pode mudar suas respostas quando quiser.',
    'page.closedLead':
      'As confirmações ainda não estão abertas — em breve enviaremos um link pessoal para todos. Obrigado pela paciência!',
    'page.deadline': 'Confirme sua presença até {date}',
    'page.deadlinePlaceholder': 'Responda em breve — a data vem logo.',

    // states
    'state.loading': 'Carregando seu convite…',
    'state.noTokenHeading': 'Precisamos do seu link pessoal',
    'state.noToken':
      'Sua confirmação abre pelo link pessoal que enviamos — procure nas suas mensagens ou no seu e-mail e toque nele, que você volta direto para cá.',
    'state.noTokenAsk': 'Peça seu link para a gente',
    'link.label': 'Ou receba seu link por e-mail',
    'link.placeholder': 'voce@example.com',
    'link.send': 'Enviar meu link por e-mail',
    'link.sending': 'Enviando…',
    'link.sent':
      'Se esse endereço estiver na nossa lista, seu link está a caminho — confira sua caixa de entrada e também o spam.',
    'link.failed': 'Não conseguimos enviar. Tente de novo, ou fale com a gente abaixo.',
    'link.needEmail': 'Por favor, informe seu e-mail.',
    'help.linkRequestHref':
      'mailto:{email}?subject=Voc%C3%AA%20pode%20me%20enviar%20meu%20link%20de%20confirma%C3%A7%C3%A3o%3F',
    'state.invalidHeading': 'Link não encontrado',
    'state.invalidToken':
      'Não encontramos um convite para este link. Talvez ele esteja desatualizado.',
    'state.backendDownHeading': 'Voltamos num instante',
    'state.retry': 'Tentar de novo',
    'state.backendDown':
      'Nosso formulário está indisponível por um instante. Tente novamente daqui a pouco, ou fale com a gente (abaixo) que resolvemos.',

    // events
    'event.beachPicnic': 'Fogueira de Boas-Vindas',
    'event.rehearsalDinner': 'Jantar de Ensaio',
    'event.ceremonyReception': 'Casamento — cerimônia e recepção',
    'event.dayAfterBrunch': 'Café da manhã de despedida',
    'event.willYouAttend': 'Você vai?',
    'event.dateUnknown': 'Data a confirmar',
    'event.beachPicnicWhen': '19h',
    'event.beachPicnicWhere': 'Praia Norte, {city}',
    'event.rehearsalDinnerWhen': '19h30',
    'event.rehearsalDinnerWhere': 'The Boathouse, {area}',
    'event.ceremonyReceptionWhen': '16h45',
    'event.ceremonyReceptionWhere': '{venue}, {area}',
    'event.dayAfterBrunchWhen': '9h30',
    'event.dayAfterBrunchWhere': 'Feira de Harbor Hill',
    'event.beachPicnicNote':
      'Bem-vindos a {city}! Vamos abrir o fim de semana em volta de uma fogueira na areia, com sopa de frutos do mar, marshmallow e um casaquinho.',
    'event.rehearsalDinnerNote':
      'Família e padrinhos, venham para um jantar tranquilo à beira da água.',
    'event.ceremonyReceptionNote': 'Traje: social de jardim. Cores vivas são bem-vindas.',
    'event.dayAfterBrunchNote':
      'Café, pães doces e uma última volta pela feira antes de todo mundo voltar para casa.',
    'event.yes': 'Sim, pode contar comigo',
    'event.no': 'Não vou conseguir ir',

    // companions
    'companions.heading': 'Seu grupo',
    'companions.plusOneLabel': 'Seu acompanhante',
    'companions.plusOneName': 'Nome do seu acompanhante',
    'companions.plusOnePlaceholder': 'Nome completo',
    'companions.bringPlusOne': 'Vou levar um acompanhante',
    'companions.childrenLabel': 'Crianças',
    'companions.childCount': 'Quantas crianças vão?',
    'companions.childName': 'Nome da criança',
    'companions.childNamePlaceholder': 'Nome da criança (opcional)',
    'companions.childAge': 'Idade',
    'companions.childAgePlaceholder': 'Idade em anos',
    'companions.none': 'Nenhuma',

    // extra fields
    'field.dietary': 'Restrições alimentares',
    'field.dietaryHelp': 'Alergias, vegetariano, vegano, qualquer coisa que devemos saber.',
    'field.dietaryPlaceholder': 'ex.: vegetariano, alergia a castanhas',
    'field.song': 'Pedido de música',
    'field.songHelp': 'Uma música que te leva para a pista de dança.',
    'field.songPlaceholder': 'Artista — música',
    'field.notes': 'Mais alguma coisa?',
    'field.notesPlaceholder': 'Um recado para a gente',

    // language
    'lang.label': 'Idioma',

    // stepper
    'step.of': 'Etapa {n} de {total}',
    'step.next': 'Continuar',
    'step.back': 'Voltar',
    'step.detailsHeading': 'Últimos detalhes',
    'step.reviewHeading': 'Tudo certo?',
    'step.reviewLead': 'Dê uma olhada e envie para a gente.',
    'step.change': 'Alterar',
    'step.editAnswers': 'Alterar minhas respostas',
    'step.notAnswered': 'Ainda sem resposta',
    'step.justYou': 'Só você',
    'step.nothingAdded': 'Nada adicionado',

    // submit + results
    'submit.button': 'Enviar Confirmação',
    'submit.sending': 'Enviando…',
    'submit.slow': 'Ainda enviando — isso pode levar alguns segundos. Não feche esta página.',
    'review.alreadySaved':
      'Sua confirmação está salva. Você pode mudar suas respostas aqui quando quiser — enviar de novo apenas atualiza.',
    'review.partyPolicy':
      'Acompanhantes e crianças só estão convidados quando incluídos neste formulário de confirmação. Se quiser conversar sobre uma exceção, é só falar com a gente.',
    'submit.update': 'Atualizar Confirmação',
    'submit.success': 'Obrigado — sua confirmação foi registrada!',
    'submit.successEdit':
      'Salvo. Você pode reabrir este link e mudar suas respostas quando quiser, até o prazo final.',
    'submit.declinedHeading': 'Obrigado por avisar',
    'submit.declinedAll':
      'Vamos sentir sua falta — mas entendemos. Você pode mudar de ideia a qualquer momento, até o prazo final.',
    'submit.error':
      'Algo deu errado ao salvar sua confirmação. Tente de novo, ou fale com a gente (abaixo).',
    'submit.unsure':
      'Não recebemos resposta, então não sabemos se sua confirmação foi salva. Abra seu link pessoal de novo em alguns minutos para conferir — ou fale com a gente (abaixo) que confirmamos para você.',
    'submit.clamped':
      'Um aviso rápido: ajustamos o tamanho do seu grupo para combinar com o seu convite. Se isso parecer errado, é só falar com a gente.',

    // validation
    'valid.eventRequired': 'Por favor, responda sim ou não para cada evento.',
    'valid.eventRequiredNamed': '{event}: responda sim ou não.',
    'valid.plusOneNameRequired':
      'Por favor, informe o nome do seu acompanhante (ou desmarque a opção de acompanhante).',
    'valid.childAgeRequired': 'Por favor, informe a idade de cada criança em anos (0–17).',

    // "this isn't me" path
    'help.heading': 'Não sou eu / convite de outra pessoa?',
    'help.body':
      'Se este convite não for seu, por favor não preencha — é só falar com a gente que enviamos o link certo.',
    'help.contact': 'Mande um e-mail para a gente',
    'help.contactHref':
      'mailto:{email}?subject=Uma%20d%C3%BAvida%20sobre%20nossa%20confirma%C3%A7%C3%A3o',

    // privacy
    'privacy.note':
      'Usamos essas informações apenas para o casamento. Seus dados ficam só com a gente.',

    // share-your-photos CTA
    'share.heading': 'Compartilhe suas fotos com a gente 📸',
    'share.body':
      'Tem fotos favoritas da gente? Adicione à galeria — leva só alguns segundos.',
    'share.bodyClosed':
      'As confirmações abrem em breve — mas você já pode adicionar suas fotos favoritas da gente à galeria por aqui.',
    'share.button': 'Compartilhar fotos',
  },
} as const;

export type RsvpKey = keyof (typeof rsvp)['en'];

// Compile-time parity guard: pt-BR must satisfy the EN key set.
const _enforceParity: Record<Locale, Record<RsvpKey, string>> = rsvp;
void _enforceParity;

/** `const t = useRsvpTranslations(locale); t('submit.button')` — falls back to EN. */
export function useRsvpTranslations(locale: Locale) {
  return function t(key: RsvpKey, vars?: Record<string, string>): string {
    const table = rsvp[locale] as Record<RsvpKey, string>;
    let s = fillConfigVars(table[key] ?? rsvp[DEFAULT_LOCALE][key]);
    if (vars) {
      for (const k in vars) {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
      }
    }
    return s;
  };
}

/** The full EN+PT dictionary for a locale — handed to the Svelte island as a prop. */
export function getRsvpDict(locale: Locale): Record<RsvpKey, string> {
  const table = rsvp[locale] as Record<RsvpKey, string>;
  return Object.fromEntries(
    Object.entries(table).map(([k, v]) => [k, fillConfigVars(v)]),
  ) as Record<RsvpKey, string>;
}
