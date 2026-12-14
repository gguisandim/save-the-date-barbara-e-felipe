export type Locale = "pt-BR" | "en";

export type TranslationDictionary = {
  language: {
    label: string;
    portuguese: string;
    english: string;
  };
  hero: {
    ambience: string;
    autoplayFallback: string;
  };
  loading: {
    preparing: string;
    blocked: string;
    slow: string;
    start: string;
    retry: string;
    audioBlocked: string;
    audioError: string;
    startMusic: string;
  };
  countdown: {
    days: string;
    hours: string;
    minutes: string;
    seconds: string;
    ariaLabel: string;
    finished: string;
  };
  audio: {
    listen: string;
    turnOff: string;
  };
  event: {
    sectionLabel: string;
    date: string;
    numericDate: string;
    mapsLink: string;
    weddingIntro: string;
    quoteLine1: string;
    quoteLine2: string;
  };
  photos: {
    sunset: string;
    sail: string;
    kiss: string;
    look: string;
    water: string;
    closing: string;
  };
  closing: {
    titleLine1: string;
    titleLine2: string;
    invitationCopy: string;
    cta: string;
    disclaimer: string;
    backToStart: string;
  };
  form: {
    close: string;
    titleLine1: string;
    titleLine2: string;
    description: string;
    countryQuestion: string;
    countryPlaceholder: string;
    countryBrazil: string;
    countryCanada: string;
    countryUS: string;
    countryIreland: string;
    irishStreet: string;
    irishStreetPlaceholder: string;
    irishAddressLine2: string;
    irishAddressLine2Placeholder: string;
    irishTown: string;
    county: string;
    countyPlaceholder: string;
    eircode: string;
    internationalStreet: string;
    internationalStreetPlaceholder: string;
    unit: string;
    unitPlaceholder: string;
    province: string;
    provincePlaceholder: string;
    canadianPostalCode: string;
    zipCode: string;
    fullName: string;
    fullNamePlaceholder: string;
    postalCode: string;
    postalCodePlaceholder: string;
    street: string;
    streetPlaceholder: string;
    number: string;
    numberPlaceholder: string;
    complement: string;
    complementPlaceholder: string;
    neighborhood: string;
    neighborhoodPlaceholder: string;
    city: string;
    cityPlaceholder: string;
    state: string;
    statePlaceholder: string;
    searchingAddress: string;
    addressFound: string;
    addressNotFound: string;
    reviewFields: string;
    submitting: string;
    submit: string;
    disclaimer: string;
    successKicker: string;
    successTitle: string;
    successMessage: string;
    successBack: string;
    genericError: string;
  };
  validation: {
    country: string;
    province: string;
    county: string;
    eircode: string;
    canadianPostalCode: string;
    zipCode: string;
    fullName: string;
    cep: string;
    street: string;
    number: string;
    neighborhood: string;
    city: string;
    state: string;
    tooLong: string;
  };
  api: {
    tooLarge: string;
    invalidFormat: string;
    invalidOrigin: string;
    unreadable: string;
    couldNotSubmit: string;
    reviewFields: string;
    rateLimit: string;
    persistence: string;
    idempotencyConflict: string;
  };
};

export const translations: Record<Locale, TranslationDictionary> = {
  "pt-BR": {
    language: {
      label: "Selecionar idioma",
      portuguese: "Português",
      english: "Inglês",
    },
    hero: {
      ambience: "UM INSTANTE PARA SENTIR O MAR",
      autoplayFallback: "TOQUE PARA OUVIR A MÚSICA",
    },
    loading: {
      preparing: "Preparando nossa história…",
      blocked: "Toque para iniciar a experiência.",
      slow: "O vídeo está demorando a carregar.",
      start: "Iniciar experiência",
      retry: "Tentar novamente",
      audioBlocked: "Toque para começar nossa história com música.",
      audioError: "A música está demorando a iniciar.",
      startMusic: "Entrar com música",
    },
    countdown: {
      days: "DIAS",
      hours: "HORAS",
      minutes: "MINUTOS",
      seconds: "SEGUNDOS",
      ariaLabel: "Contagem regressiva até o casamento",
      finished: "O GRANDE DIA CHEGOU",
    },
    audio: {
      listen: "OUVIR MÚSICA",
      turnOff: "DESLIGAR SOM",
    },
    event: {
      sectionLabel: "Save the Date de Bárbara e Felipe",
      date: "7 de agosto de 2027",
      numericDate: "07.08.2027",
      mapsLink: "Ver no Google Maps",
      weddingIntro: "para o casamento de",
      quoteLine1: "(você deságua em mim,",
      quoteLine2: "e eu, oceano)",
    },
    photos: {
      sunset: "Bárbara abraça Felipe no veleiro, junto ao mar",
      sail: "Bárbara e Felipe em pé no veleiro apontando para o horizonte",
      kiss: "Bárbara e Felipe se beijando no barco",
      look: "Bárbara e Felipe olhando um para o outro",
      water: "Os pés de Bárbara e Felipe tocando a água",
      closing: "Bárbara e Felipe sentados no veleiro, olhando para o horizonte",
    },
    closing: {
      titleLine1: "Queremos você",
      titleLine2: "perto de nós.",
      invitationCopy: "Se você deseja compartilhar esse momento com a gente, deixe seu endereço para enviarmos nosso convite.",
      cta: "QUERO RECEBER MEU CONVITE",
      disclaimer: "O formulário não representa confirmação de presença.",
      backToStart: "VOLTAR AO INÍCIO",
    },
    form: {
      close: "Fechar formulário",
      titleLine1: "Nosso convite",
      titleLine2: "está a caminho.",
      description: "Queremos que o nosso convite chegue até você. Preencha seus dados abaixo.",
      countryQuestion: "Em qual país você reside?",
      countryPlaceholder: "Selecione o país",
      countryBrazil: "Brasil",
      countryCanada: "Canadá",
      countryUS: "Estados Unidos",
      countryIreland: "Irlanda",
      irishStreet: "ENDEREÇO — LINHA 1",
      irishStreetPlaceholder: "Rua e número ou nome da residência",
      irishAddressLine2: "ENDEREÇO — LINHA 2 (OPCIONAL)",
      irishAddressLine2Placeholder: "Apartamento, unidade, localidade ou townland",
      irishTown: "CIDADE / POST TOWN",
      county: "CONDADO (OPCIONAL)",
      countyPlaceholder: "Selecione o condado, se aplicável",
      eircode: "EIRCODE (OPCIONAL, RECOMENDADO)",
      internationalStreet: "ENDEREÇO (RUA E NÚMERO)",
      internationalStreetPlaceholder: "Ex.: 123 Main Street",
      unit: "UNIDADE / APARTAMENTO (OPCIONAL)",
      unitPlaceholder: "Ex.: Apt. 4B",
      province: "PROVÍNCIA / TERRITÓRIO",
      provincePlaceholder: "Selecione a província",
      canadianPostalCode: "CÓDIGO POSTAL",
      zipCode: "ZIP CODE",
      fullName: "NOME COMPLETO",
      fullNamePlaceholder: "Nome e sobrenome",
      postalCode: "CEP",
      postalCodePlaceholder: "00000-000",
      street: "RUA OU AVENIDA",
      streetPlaceholder: "Nome da rua ou avenida",
      number: "NÚMERO",
      numberPlaceholder: "Nº",
      complement: "COMPLEMENTO (OPCIONAL)",
      complementPlaceholder: "Apartamento, bloco ou referência",
      neighborhood: "BAIRRO",
      neighborhoodPlaceholder: "Bairro",
      city: "CIDADE",
      cityPlaceholder: "Cidade",
      state: "ESTADO",
      statePlaceholder: "UF",
      searchingAddress: "Buscando endereço…",
      addressFound: "Endereço encontrado. Você pode editá-lo.",
      addressNotFound: "Não encontramos o CEP. Preencha o endereço manualmente.",
      reviewFields: "Revise os campos destacados antes de continuar.",
      submitting: "GUARDANDO SEU ENDEREÇO…",
      submit: "ENVIAR MEU ENDEREÇO",
      disclaimer: "Este formulário é somente para o envio do convite e não representa confirmação de presença.",
      successKicker: "ENDEREÇO RECEBIDO",
      successTitle: "Recebemos seu endereço.",
      successMessage: "Em breve, nosso convite chegará até você!",
      successBack: "Voltar à nossa história",
      genericError: "Não foi possível enviar seu endereço.",
    },
    validation: {
      country: "Selecione o país onde você reside.",
      province: "Selecione uma província ou território do Canadá.",
      county: "Selecione um condado válido da Irlanda.",
      eircode: "Informe um Eircode válido (ex.: D6W P993).",
      canadianPostalCode: "Informe um código postal canadense válido (ex.: K1A 0B1).",
      zipCode: "Informe um ZIP Code válido (5 dígitos ou ZIP+4).",
      fullName: "Informe o nome completo.",
      cep: "Informe um CEP válido com 8 números.",
      street: "Informe a rua ou avenida.",
      number: "Informe o número.",
      neighborhood: "Informe o bairro.",
      city: "Informe a cidade.",
      state: "Selecione o estado.",
      tooLong: "Este campo excede o limite permitido.",
    },
    api: {
      tooLarge: "Requisição muito grande.",
      invalidFormat: "Formato de envio inválido.",
      invalidOrigin: "Origem de envio inválida.",
      unreadable: "Não foi possível ler os dados enviados.",
      couldNotSubmit: "Não foi possível concluir o envio.",
      reviewFields: "Revise os campos destacados.",
      rateLimit: "Muitas tentativas. Aguarde um pouco antes de enviar novamente.",
      persistence: "Não foi possível guardar seu endereço agora. Tente novamente em instantes.",
      idempotencyConflict: "Os dados foram alterados após uma tentativa anterior. Revise e envie novamente.",
    },
  },
  en: {
    language: {
      label: "Select language",
      portuguese: "Portuguese",
      english: "English",
    },
    hero: {
      ambience: "A MOMENT TO FEEL THE OCEAN",
      autoplayFallback: "TAP TO PLAY THE MUSIC",
    },
    loading: {
      preparing: "Preparing our story…",
      blocked: "Tap to begin the experience.",
      slow: "The video is taking longer to load.",
      start: "Begin experience",
      retry: "Try again",
      audioBlocked: "Tap to begin our story with music.",
      audioError: "The music is taking longer to start.",
      startMusic: "Enter with music",
    },
    countdown: {
      days: "DAYS",
      hours: "HOURS",
      minutes: "MINUTES",
      seconds: "SECONDS",
      ariaLabel: "Countdown to the wedding",
      finished: "OUR WEDDING DAY IS HERE",
    },
    audio: {
      listen: "PLAY MUSIC",
      turnOff: "TURN SOUND OFF",
    },
    event: {
      sectionLabel: "Bárbara and Felipe's Save the Date",
      date: "August 7, 2027",
      numericDate: "08.07.2027",
      mapsLink: "View on Google Maps",
      weddingIntro: "for the wedding of",
      quoteLine1: "(você deságua em mim,",
      quoteLine2: "e eu, oceano)",
    },
    photos: {
      sunset: "Bárbara embraces Felipe on the sailboat by the sea",
      sail: "Bárbara and Felipe standing on the sailboat and pointing toward the horizon",
      kiss: "Bárbara and Felipe kissing on the boat",
      look: "Bárbara and Felipe looking at each other",
      water: "Bárbara and Felipe dipping their feet into the water",
      closing: "Bárbara and Felipe sitting on the sailboat, looking toward the horizon",
    },
    closing: {
      titleLine1: "We want you",
      titleLine2: "by our side.",
      invitationCopy: "If you would like to share this special moment with us, please share your mailing address so we can send you our wedding invitation.",
      cta: "SEND ME AN INVITATION",
      disclaimer: "Submitting this form does not confirm your attendance.",
      backToStart: "BACK TO THE BEGINNING",
    },
    form: {
      close: "Close form",
      titleLine1: "Our invitation",
      titleLine2: "is on its way.",
      description: "We would love to send you our wedding invitation. Please fill in your details below.",
      countryQuestion: "Which country do you live in?",
      countryPlaceholder: "Select your country",
      countryBrazil: "Brazil",
      countryCanada: "Canada",
      countryUS: "United States",
      countryIreland: "Ireland",
      irishStreet: "ADDRESS LINE 1",
      irishStreetPlaceholder: "Street and number or house name",
      irishAddressLine2: "ADDRESS LINE 2 (IF APPLICABLE)",
      irishAddressLine2Placeholder: "Apartment, unit, locality or townland",
      irishTown: "CITY / POST TOWN",
      county: "COUNTY (IF APPLICABLE)",
      countyPlaceholder: "Select county, if applicable",
      eircode: "EIRCODE (OPTIONAL, RECOMMENDED)",
      internationalStreet: "STREET ADDRESS",
      internationalStreetPlaceholder: "e.g. 123 Main Street",
      unit: "UNIT / APT. (IF APPLICABLE)",
      unitPlaceholder: "e.g. Apt. 4B",
      province: "PROVINCE / TERRITORY",
      provincePlaceholder: "Select province",
      canadianPostalCode: "POSTAL CODE",
      zipCode: "ZIP CODE",
      fullName: "FULL NAME",
      fullNamePlaceholder: "First and last name",
      postalCode: "POSTAL CODE",
      postalCodePlaceholder: "00000-000",
      street: "STREET ADDRESS",
      streetPlaceholder: "Street or avenue",
      number: "STREET NUMBER",
      numberPlaceholder: "No.",
      complement: "ADDRESS LINE 2 (OPTIONAL)",
      complementPlaceholder: "Apartment, unit or additional details",
      neighborhood: "NEIGHBORHOOD",
      neighborhoodPlaceholder: "Neighborhood",
      city: "CITY",
      cityPlaceholder: "City",
      state: "STATE",
      statePlaceholder: "State / UF",
      searchingAddress: "Looking up your address…",
      addressFound: "Address found. You can edit it if needed.",
      addressNotFound: "We could not find this postal code. Please enter the address manually.",
      reviewFields: "Please review the highlighted fields before continuing.",
      submitting: "SUBMITTING YOUR ADDRESS…",
      submit: "SUBMIT MY MAILING ADDRESS",
      disclaimer: "Submitting this form does not confirm your attendance.",
      successKicker: "ADDRESS RECEIVED",
      successTitle: "We received your mailing address.",
      successMessage: "Our invitation will be on its way to you soon!",
      successBack: "Back to our story",
      genericError: "We could not submit your address.",
    },
    validation: {
      country: "Select the country you live in.",
      province: "Select a Canadian province or territory.",
      county: "Select a valid Irish county.",
      eircode: "Enter a valid Eircode (e.g. D6W P993).",
      canadianPostalCode: "Enter a valid Canadian postal code (e.g. K1A 0B1).",
      zipCode: "Enter a valid ZIP Code (5 digits or ZIP+4).",
      fullName: "Please enter your full name.",
      cep: "Please enter a valid 8-digit Brazilian postal code.",
      street: "Please enter your street address.",
      number: "Please enter the street number.",
      neighborhood: "Please enter your neighborhood.",
      city: "Please enter your city.",
      state: "Please select your state.",
      tooLong: "This field exceeds the allowed length.",
    },
    api: {
      tooLarge: "The request is too large.",
      invalidFormat: "Invalid submission format.",
      invalidOrigin: "Invalid submission origin.",
      unreadable: "We could not read the submitted information.",
      couldNotSubmit: "We could not complete your submission.",
      reviewFields: "Please review the highlighted fields.",
      rateLimit: "Too many attempts. Please wait a little before trying again.",
      persistence: "We could not save your address right now. Please try again shortly.",
      idempotencyConflict: "The details changed after an earlier attempt. Please review and submit again.",
    },
  },
};

export function getTranslations(locale: Locale) {
  return translations[locale];
}

export function localeFromLanguageHeader(value: string | null): Locale {
  return value?.toLowerCase().startsWith("en") ? "en" : "pt-BR";
}
