/** Customer-facing texts of the checkout components. Override any of them with the `texts` prop. */
export type CheckoutTexts = {
  loading: string
  error: string
  retry: string
  none: string
  free: string
  day: string
  days: string
  amountToFree: string
  codFee: string
  choosePoint: string
  searchPlaceholder: string
  search: string
  useLocation: string
  locationFailed: string
  searching: string
  noPoints: string
  nearTo: string
  selected: string
  select: string
  change: string
  noCod: string
  locker: string
  parcelshop: string
  map: string
}

export const CHECKOUT_TEXTS: Record<string, CheckoutTexts> = {
  sl: {
    loading: 'Nalagam načine dostave …',
    error: 'Načinov dostave ni bilo mogoče naložiti.',
    retry: 'Poskusi znova',
    none: 'Za to naročilo in državo ni na voljo nobenega načina dostave.',
    free: 'Brezplačno',
    day: '{from} delovni dan',
    days: '{from}–{to} delovnih dni',
    amountToFree: 'Še {amount} do brezplačne dostave',
    codFee: '+ {amount} za plačilo po povzetju',
    choosePoint: 'Izberite prevzemno mesto',
    searchPlaceholder: 'Naslov, kraj ali poštna številka',
    search: 'Išči',
    useLocation: 'Uporabi mojo lokacijo',
    locationFailed: 'Lokacije ni bilo mogoče določiti. Vpišite naslov ali kraj.',
    searching: 'Iščem …',
    noPoints: 'Ni zadetkov. Poskusite z drugim krajem ali poštno številko.',
    nearTo: 'Najbližja prevzemna mesta: {label}',
    selected: 'Izbrano',
    select: 'Izberi',
    change: 'Spremeni',
    noCod: 'brez plačila po povzetju',
    locker: 'Paketomat',
    parcelshop: 'Prevzemno mesto',
    map: 'Zemljevid prevzemnih mest',
  },
  en: {
    loading: 'Loading delivery options …',
    error: 'The delivery options could not be loaded.',
    retry: 'Try again',
    none: 'No delivery option is available for this order and country.',
    free: 'Free',
    day: '{from} working day',
    days: '{from}–{to} working days',
    amountToFree: '{amount} more for free delivery',
    codFee: '+ {amount} for cash on delivery',
    choosePoint: 'Choose a pickup point',
    searchPlaceholder: 'Address, town or postal code',
    search: 'Search',
    useLocation: 'Use my location',
    locationFailed: 'Your location could not be determined. Enter an address or town.',
    searching: 'Searching …',
    noPoints: 'Nothing found. Try another town or postal code.',
    nearTo: 'Nearest pickup points: {label}',
    selected: 'Selected',
    select: 'Select',
    change: 'Change',
    noCod: 'no cash on delivery',
    locker: 'Parcel locker',
    parcelshop: 'Parcel shop',
    map: 'Map of pickup points',
  },
  de: {
    loading: 'Lieferoptionen werden geladen …',
    error: 'Die Lieferoptionen konnten nicht geladen werden.',
    retry: 'Erneut versuchen',
    none: 'Für diese Bestellung und dieses Land ist keine Lieferoption verfügbar.',
    free: 'Kostenlos',
    day: '{from} Werktag',
    days: '{from}–{to} Werktage',
    amountToFree: 'Noch {amount} bis zur kostenlosen Lieferung',
    codFee: '+ {amount} für Nachnahme',
    choosePoint: 'Abholort wählen',
    searchPlaceholder: 'Adresse, Ort oder Postleitzahl',
    search: 'Suchen',
    useLocation: 'Meinen Standort verwenden',
    locationFailed: 'Ihr Standort konnte nicht ermittelt werden. Geben Sie eine Adresse oder einen Ort ein.',
    searching: 'Suche …',
    noPoints: 'Nichts gefunden. Versuchen Sie einen anderen Ort oder eine andere Postleitzahl.',
    nearTo: 'Nächstgelegene Abholorte: {label}',
    selected: 'Ausgewählt',
    select: 'Wählen',
    change: 'Ändern',
    noCod: 'keine Nachnahme',
    locker: 'Paketstation',
    parcelshop: 'Paketshop',
    map: 'Karte der Abholorte',
  },
  hr: {
    loading: 'Učitavam načine dostave …',
    error: 'Načine dostave nije bilo moguće učitati.',
    retry: 'Pokušaj ponovno',
    none: 'Za ovu narudžbu i državu nema dostupnog načina dostave.',
    free: 'Besplatno',
    day: '{from} radni dan',
    days: '{from}–{to} radnih dana',
    amountToFree: 'Još {amount} do besplatne dostave',
    codFee: '+ {amount} za plaćanje pouzećem',
    choosePoint: 'Odaberite mjesto preuzimanja',
    searchPlaceholder: 'Adresa, mjesto ili poštanski broj',
    search: 'Traži',
    useLocation: 'Koristi moju lokaciju',
    locationFailed: 'Lokaciju nije bilo moguće odrediti. Upišite adresu ili mjesto.',
    searching: 'Tražim …',
    noPoints: 'Nema rezultata. Pokušajte s drugim mjestom ili poštanskim brojem.',
    nearTo: 'Najbliža mjesta preuzimanja: {label}',
    selected: 'Odabrano',
    select: 'Odaberi',
    change: 'Promijeni',
    noCod: 'bez plaćanja pouzećem',
    locker: 'Paketomat',
    parcelshop: 'Mjesto preuzimanja',
    map: 'Karta mjesta preuzimanja',
  },
  sr: {
    loading: 'Učitavam načine dostave …',
    error: 'Načine dostave nije bilo moguće učitati.',
    retry: 'Pokušaj ponovo',
    none: 'Za ovu porudžbinu i državu nema dostupnog načina dostave.',
    free: 'Besplatno',
    day: '{from} radni dan',
    days: '{from}–{to} radnih dana',
    amountToFree: 'Još {amount} do besplatne dostave',
    codFee: '+ {amount} za plaćanje pouzećem',
    choosePoint: 'Izaberite mesto preuzimanja',
    searchPlaceholder: 'Adresa, mesto ili poštanski broj',
    search: 'Traži',
    useLocation: 'Koristi moju lokaciju',
    locationFailed: 'Lokaciju nije bilo moguće odrediti. Upišite adresu ili mesto.',
    searching: 'Tražim …',
    noPoints: 'Nema rezultata. Pokušajte sa drugim mestom ili poštanskim brojem.',
    nearTo: 'Najbliža mesta preuzimanja: {label}',
    selected: 'Izabrano',
    select: 'Izaberi',
    change: 'Promeni',
    noCod: 'bez plaćanja pouzećem',
    locker: 'Paketomat',
    parcelshop: 'Paket šop',
    map: 'Mapa mesta preuzimanja',
  },
  mk: {
    loading: 'Се вчитуваат начините на достава …',
    error: 'Начините на достава не можеа да се вчитаат.',
    retry: 'Обиди се повторно',
    none: 'За оваа нарачка и држава нема достапен начин на достава.',
    free: 'Бесплатно',
    day: '{from} работен ден',
    days: '{from}–{to} работни дена',
    amountToFree: 'Уште {amount} до бесплатна достава',
    codFee: '+ {amount} за плаќање при достава',
    choosePoint: 'Изберете место за подигнување',
    searchPlaceholder: 'Адреса, место или поштенски број',
    search: 'Барај',
    useLocation: 'Користи ја мојата локација',
    locationFailed: 'Локацијата не можеше да се одреди. Внесете адреса или место.',
    searching: 'Барам …',
    noPoints: 'Нема резултати. Обидете се со друго место или поштенски број.',
    nearTo: 'Најблиски места за подигнување: {label}',
    selected: 'Избрано',
    select: 'Избери',
    change: 'Промени',
    noCod: 'без плаќање при достава',
    locker: 'Пакетомат',
    parcelshop: 'Пункт за подигнување',
    map: 'Мапа на места за подигнување',
  },
}

export const checkoutTexts = (locale?: string, overrides?: Partial<CheckoutTexts>): CheckoutTexts => ({ ...(CHECKOUT_TEXTS[String(locale ?? 'sl').slice(0, 2).toLowerCase()] ?? CHECKOUT_TEXTS.en), ...(overrides ?? {}) })
