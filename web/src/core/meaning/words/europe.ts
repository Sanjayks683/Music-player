import type { LangData } from '../lexicon';
/** Lyrics are typed with and without accents, so both sides lose them. */
const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/^(?:qu|[ldjmtsnc])'(?=[a-z]{2})/, '');
const ES_V = /^(?:o|as|a|amos|ais|an|e|aste|aron|aba|abas|abamos|aban|ar|are|aras|ara|aremos|aran|aria|arias|ando|ado|ada|ados|adas|es|emos|en|i|io|imos|iste|ieron|ia|ias|iamos|ian|er|ere|eras|era|eran|eria|ir|ire|iras|ira|iremos|iran|iria|iendo|yendo|ido|ida|idos|idas|ad|ed|id|iera|iese|ase|ue|ues|uen|uemos)?(?:me|te|se|nos|les?|l[oa]s?|mel[oa]s?|tel[oa]s?|sel[oa]s?)?$/;
export const es: LangData = {
  norm: flat, nouns: /^e?s$/, verbs: ES_V,
  words: `
fall caer- cae caes caen caigo caiga caido caida cai cayo cayendo caiste derrumb- desplom-
rise levant- alz- subi- sube suben subo
jump salt- brinc-
run corr- correteando
walk~ camin- caminando pasos paso~ andando
fly vol- vuel- vuelo vuelos alas
float flot-
sink hund-
spin gir- vueltas
swing balance- mec-
shake tembl- tiembl- sacud- estremec-
dance bail- danz- baile danza perreo perre- salsa cumbia
hit golpe- golpe golpes
push empuj-
pull jal- arrastr-
break romp- rompe rompi roto rota rotos quiebr- quebr- romper
melt derret- derrit-
climb trep- escal-
slide desliz- resbal-
chase persig- persegu-
grow crec- crezc-
fade desvanec- desaparec- borr- esfum-
open abr- abre abierto abierta abiertos
close cerr- cierr-
stop deten- detien- detener
wait esper- espera
hold abraz- abrazo abrazos agarr- sujet- abrazame
leave adios despedida marcharse abandon-
return regres- volver vuelve vuelvo vuelvas volvere volvio volviste volvamos vuelva regreso
burn quem- ard- arde ardiendo ardiente encend- enciend-
freeze congel-
wake despert- despiert-
sleep dorm- duerm-
hide escond- secreto secretos
explode explot- explosion bomba estall-
drown ahog-
bleed sangr- sangre
fire fuego fuegos llama! hoguera incendio candela
water agua aguas rio rios lago cascada fuente
sea mar mares oceano ola olas marea
sea~ playa playas arena orilla isla
rain lluvia lluvias llov- lluev- llovizna aguacero
snow nieve nevando
snow~ invierno
ice hielo
wind viento vientos brisa
storm tormenta tormentas trueno truenos tempestad huracan
lightning rayo~ rayos~ relampago relampagos electrica
sun sol soles soleado soleada
sun~ verano
moon luna lunas
star estrella estrellas lucero luceros
sky cielo cielos cielito
cloud nube nubes
flower flor flores rosa rosas clavel jardin primavera~
tree arbol arboles bosque selva hoja hojas
mountain montana montanas sierra cerro
earth tierra
earth~ mundo
rainbow arcoiris
smoke humo niebla ceniza cenizas polvo
light luz luces brill- brillo farol vela! velas~ resplandor
dark oscuridad oscuro oscura tinieblas
night noche noches medianoche nochecita
night~ atardecer anochecer
morning amanecer aurora madrugada mananita alba amanece
shadow sombra sombras
love amor amores am-~ amar amo amas ama! amado amada amante amantes enamor-
love~ corazon corazones romance carino pasion
kiss bes- beso besos besito besitos
cry llor- lagrima lagrimas llanto
laugh reir risa risas carcajada reirme
smile sonri- sonrisa sonrisas
smile~ feliz felicidad alegria alegre
anger rabia furia odio odi-
fear miedo miedos temor terror asust-
lonely soledad solito solita soledades
lonely~ solo! sola! solos! solas!
pain dolor dolores herida heridas duele duelen duela sufr- sufrimiento cicatriz cicatrices pena~ penas~
peace paz calma~ tranquil-
dream sueno suenos sonar sonando sonador sone
crazy loco loca locos locura enloquec-
drunk borracho borracha embriag- emborrach- ebrio
pray rez- oracion plegaria aleluya bendicion~
hope esperanza esperanzas fe~
death muerte muert- mor- muer- mat-
life vivir vivo vive vivos viva~ vivire vivimos vivi- latido latidos
life~ vida vidas respir-
soul alma almas espiritu
beauty hermosa hermoso belleza bella bello preciosa linda~ lindo~ bonita~ bonito~ guapa~
loud grit- grito gritos fuerte~ ruido
whisper susurr- susurro murmur-
sing cant- cancion canciones canto melodia guitarra~ guitarras~
sing~ musica
silence silencio callad- callate callar callados
echo eco ecos
beat tambor tambores ritmo bombo compas~
bell campana campanas
time~ tiempo tiempos
clock reloj relojes
clock~ segundos minutos
money dinero plata~ billete billetes
gold oro dorado dorada tesoro
gem diamante diamantes perla perlas joya joyas cristal~
crown rey reina reyes corona princesa trono
road camino caminos carretera calle calles sendero
road~ viaje
car carro coche auto autos moto~
train tren trenes
plane avion aviones
boat barco barcos barca velero nave~
home casa casas hogar
city ciudad ciudades barrio~
door puerta puertas
key llave llaves
window ventana ventanas
eyes ojo ojos ojitos
eyes~ mirada miradas
hand mano manos dedos
bird pajaro pajaros ave~ aves paloma palomas gaviota
butterfly mariposa mariposas
gun pistola pistolas bala balas dispar-
knife cuchillo punal navaja espada
phone telefono celular
letter carta cartas
party fiesta fiestas parranda rumba~ celebr- pachanga
drink trag- trago tragos vino tequila ron! cerveza copa copas champan licor beb- botella~
game juego juegos
war guerra batalla lucha~ soldado guerrero
ghost fantasma fantasmas
god dios jesus cristo senor! virgen~ angel~ angeles~
mirror espejo espejos
big gigante inmenso inmensa enorme
small pequeno pequena chiquito chiquita pequenito
high alto alta altura alturas
low bajo!
deep profundo profunda profundidad hondo
many mil miles millon millones cien
half mitad medio! media!
forever siempre~ eterno eterna eternidad eternamente infinito
up~ arriba
down~ abajo
away lejos lejania distancia
near cerca cerquita junto~ juntito juntitos
around~ alrededor
fast rapido rapida deprisa
slow despacio lento lenta despacito suavecito
hot calor caliente
cold frio fria
heavy pesado pesada
#red rojo roja rojos rojas
#blue azul azules
#green verde verdes
#yellow amarillo amarilla
#black negro negra negros negras
#white blanco blanca blancos blancas
#purple morado morada
#pink rosado rosada
@club disco discoteca dj perreo cadera caderas cintura
@road viajero maleta kilometros
@temple bendito bendita iglesia santo santa gloria senor
@battle campeon enemigo victoria
@heart mami papi bebe
+ bueno buena mejor dulce lindo gracias bien gozar libre suerte
- malo mala peor triste tristeza mentira mentiras mentirosa perdi- perdido perdida olvid- olvido traicion error culpa sufro
* vamos dale ya eh ay wepa sabor
x materia- material- moral- mate sujeto sujeta puerto rico rica veneno curar curarme par ver cada nada sobre rama temprano ahi hoja cara boca piel cuerpo dia dias hora horas momento mirar mira miro ver veo verte llamar llamo pero toda todo todos cosa cosas nombre recuerdo recuerdos manana hoy ayer cama come coma paraiso
`,
  phrases: `
heartbreak= romp*|part*|roto|rota|quebr*|destroz*|rompiste me|te|mi|tu|el|en|todo? mi|tu|el|pedazos? corazon|corazones ; corazon|corazones partido|partio|roto|rotos|destrozado|herido|quebrado|quebranto ; me|te|se rompe|rompio|rompes|rompiste|partio|parte|partiste el|mi|tu corazon|alma
love= me|te|se|nos|estoy|estar|quede|he? <love> de ti|mi|ella|el|vos|usted ; te quiero|amo|adoro ; me quieres|quiere|amas ; perdidamente enamorado|enamorada ; hacer el amor ; hacerte el amor
leave= me|te|se|nos voy|vas|va|fui|fuiste|fue|vamos|ire|iras|iba|marcho lejos|ya|de? ; dejame|dejarte|dejaste|dejo|deje|dejar ir|marchar|atras
wake= abre|abrir|abri|abro los|tus|mis ojos
close= cierra|cierro|cerrar|cerre|cierre|cerrando los|tus|mis|la|las ojos|ojitos|puerta|puertas ; ojos cerrados
stop= el tiempo se <stop>|para|paro|detiene|detuvo|detenga ; se para|paro|detuvo|detiene el tiempo|mundo|reloj
hold= entre|en tus|mis|sus brazos ; toma|tomo|dame|coge|agarra mi|tu|la mano ; no|nunca me? sueltes|soltare|suelto|soltarte|sueltas
fire= en llamas ; prend*|pega*|jugar|juego|jugando fuego|con? el|al|fuego fuego? ; a fuego lento
slow= pasito a pasito ; poco a poco ; suave suavecito ; paso a paso
return= vuelve|volver|vuelvas|regresa|regresar|vuelvo a|conmigo mi|casa|ti|conmigo|verte? ; de vuelta
turn= da|dar|dando|doy media vuelta|vueltas
spin= da|dar|dando|dan|doy vuelta|vueltas ; dando vueltas
near= a tu|mi lado ; a|al lado de ti|mi ; junto a ti|mi ; pegado|pegadito|pegadita|cerca a|de ti|mi ; quedate conmigo|aqui
lonely= sin ti|vos ; sin tu|su amor ; te extrano|echo|extrane de? menos? ; tan|muy|estoy|quedo|siento|quede solo|sola
forever= para|por siempre ; hasta el final|fin|infinito ; toda la vida|eternidad ; por los siglos
night= toda la noche
sing= la|una|esta|mi cancion
many= mil veces|besos|noches|anos
drunk= pasado|pasada de copas
crazy= vuelve|volver|vuelves|volviendo|volverme|volviste|me loco|loca ; perder|perdi|pierdo la|el cabeza|control|razon|juicio
echo~= una y otra vez ; otra vez
rise= manos|mano|las arriba ; ponte|ponerse de pie ; sal* el sol
morning= sal* el|al? sol
beat= late|laten|latir|latiendo mi|tu|el|los corazon|corazones ; mi|tu|el corazon late|palpita|latiendo
cry= rompe|romper|rompio en|a llanto|llorar
death= morir de|por amor|ti
rain= bajo la lluvia
game= jugar|juegas|jugando|jugaste|juego con|conmigo ; juego de
high= hasta el|las|tocar|tocando|al? cielo|nubes|estrellas ; por las nubes
silence= sin decir|hacer nada|palabras|ruido
x= me|te|se|nos voy|vas|va|vamos *ando|*iendo ; vale la pena ; tal vez ; paso|pasa|pasar|paso el|que|a|lo ; mi|la|una|otra media naranja ; hace|al|a|del|con|mucho|cuanto|que|todo|el|mas|este|ese|otro tiempo ; solo quiero|que|por|con|un|una|tu|a|de|me|te|se|dime ; por solo ; de paso ; paso a? ; alto ahi ; carta blanca ; a la vez ; en vez ; mil gracias ; a|de mano ; por dios ; dios mio ; ay dios ; vuelta|vuelto a ; hacer|hace|hacia|que|mucho|tengo frio|calor~ ; bajo el|la|los|las|tu|mi|un|una ; matar el tiempo ; en medio de? ; medio ambiente ; todo el mundo ; muerto|muerta de ; mor*|muero por ; de|por la manana
yes= no|nunca puedo|puedes|puede|pude dejar|parar|evitar de? / ; no|nunca paro|para|paras|dejo|dejes|dejare|dejas|deja de / ; no puedo|puedes|se|sabes? vivir|estar|dormir|respirar|seguir|ser sin / ; no solo|solamente|importa|se|sabes|es que / ; sin duda ; nada|nadie mas que ; por que no / ; no hay nada|nadie mas|como ; no mas|menos que ; si no|o no
no= ya no ; no|nunca|sin me|te|se|lo|la|nos|le? mas|quiero|quieras|vuelvas|vayas|vuelvo|voy|puedo|quieres|hay|tengo|tenga|necesito|dejes|dejare|hagas a|que|me|de|te? ; deja|dejes|dejar|dejen de
`,
  no: 'f3 no nunca jamas sin tampoco;f2 ni ningun ninguna', cut: 'pero y porque si cuando que como donde quien aunque mientras hasta pues', like: 'f como cual',
  fn: 'que de la el en y a los se del las un por con no una su para es al lo como mas o pero sus le ya este si porque esta entre cuando muy sin me hasta hay donde quien desde todo nos ni contra otros ese eso mi antes algo tu te ti yo tengo quiero estoy eres soy voy vas va ser estar fue puede puedo contigo conmigo nadie aqui asi tan he has ha dime dame ella ellos nunca vos usted tus mis hacer hace hago',
};
const PT_V = /^(?:o|as|a|amos|am|e|es|em|ei|ou|ava|avam|aram|ar|arei|aras|ara|aremos|arao|aria|ando|ado|ada|ados|adas|emos|i|iu|eu|imos|iram|eram|ia|iam|er|erei|era|ir|irei|ira|indo|endo|ido|ida|idos|idas|asse|esse|isse|ear|eio|eia|eiam|eando|eei|eou)?(?:-(?:me|te|se|nos|lhe|[lno]?[oa]s?))?$/;
export const pt: LangData = {
  norm: flat, nouns: /^(?:s|es|inho|inha|inhos|inhas)$/, verbs: PT_V,
  words: `
fall cair- cai caio caiu cairam caindo caia caido caida despenc- desab-
rise levant- subi- sobe subo sobem ergu-
jump pul- salt- pulo
run corr-
walk~ caminh- caminhando andando passos
fly voar voa voo voei voando voam voaria asa asas
float flutu-
sink afund-
spin gir- rodar roda rodando girando rodopi-
swing balanc- embal- balanco
shake tremer tremendo treme sacud- estremec-
dance danc- danca dance! bail- rebol- samb- samba sarr-
hit bater bate! batendo~ golpe-
push empurr-
pull pux- arrast-
break quebr- romp- partiu~ estilhac-
melt derret-
climb escal- trep-
slide desliz- escorreg-
grow cresc- cresco
fade desaparec- sumi- some! sumir apag- desvanec-
open abr- aberto aberta abra
close fech- fechado
stop parar parou pare! parei parado~
wait esper- espera
hold abrac- abraco abracos segur- agarr-
leave adeus despedida tchau partida
return voltar volta volte voltou voltei volto voltando retorn-
burn queim- ard- ardente
freeze congel-
wake acord- despert-
sleep dorm- durm- ninar
hide escond- segredo segredos
explode explod- bomba
drown afog-
bleed sangr- sangue
fire fogo chama! chamas fogueira incendio brasa
water agua aguas rio rios cachoeira lago
sea mar mares oceano onda ondas mare
sea~ praia praias areia
rain chuva chuvas chov- temporal
snow neve
wind vento ventos brisa ventania
storm tempestade trovao trovoes furacao
lightning raio~ raios~ relampago
sun sol ensolarado
sun~ verao
moon lua luar luas
star estrela estrelas
sky ceu ceus
cloud nuvem nuvens
flower flor flores rosas jardim primavera~
tree arvore arvores floresta
mountain montanha montanhas morro~ serra
earth terra
earth~ mundo
rainbow arco-iris
smoke fumaca neblina cinzas
light luz luzes brilh- brilho
dark escuridao escuro escura
night noite noites madrugada meia-noite
morning amanhecer aurora amanhece
shadow sombra sombras
love amor amores am- amar amo amante apaixon- paixao
love~ coracao coracoes carinho
kiss beij- beijo beijos beijinho
cry chor- lagrima lagrimas choro pranto
laugh ri! rir rindo risada riso
smile sorri- sorriso sorrisos
smile~ feliz felicidade alegria
anger raiva odio odei-
fear medo medos temor
lonely solidao sozinho sozinha
pain dor dores ferida feridas doi! doendo machuc- sofr- cicatriz
peace paz calma~
dream sonh- sonho sonhos
crazy louco louca loucura maluco maluca enlouquec- doido doida
drunk bebado bebada embriag-
pray rez- oracao prece aleluia
hope esperanca fe~
death morte morr- mat-~ morto morta
life viver vivo viva~ vive vivendo
life~ vida respir-
soul alma almas
beauty linda lindo bela~ belo~ beleza maravilhosa formosa
loud grit- grito barulho
whisper sussurr- cochich-
sing cant- cancao cancoes canto~ melodia violao~
sing~ musica
silence silencio calar calado
echo eco ecos
beat tambor batida ritmo batucada
bell sino sinos
time~ tempo tempos
clock relogio
money dinheiro grana
gold ouro dourado dourada tesouro
gem diamante diamantes perola perolas joia joias
crown rei rainha coroa princesa
road estrada caminho caminhos rua ruas
road~ viagem
car carro carros moto~
train trem trens
plane aviao
boat barco barcos navio veleiro jangada
home casa lar!
city cidade cidades favela~
door porta portas
key chave chaves
window janela janelas
eyes olho olhos
eyes~ olhar olhares
hand mao maos
bird passaro passaros passarinho beija-flor gaivota
butterfly borboleta borboletas
gun arma~ bala balas revolver tiro tiros
knife faca espada
phone telefone celular
letter carta cartas
party festa festas balada~ carnaval
drink beb- cerveja cachaca vinho gole copo~ dose
game jogo jogos
war guerra batalha
ghost fantasma
god deus jesus senhor! anjo~ anjos~
mirror espelho espelhos
big gigante imenso imensa enorme
small pequeno pequena pequenino
high alto alta
deep fundo~ profundo profunda
many mil milhao milhoes cem
half metade meia!
forever sempre~ eterno eterna eternidade infinito
up~ cima
down~ baixo
away longe distancia distante
near perto pertinho juntinho
fast rapido depressa
slow devagar devagarinho lento
hot quente calor
cold frio fria gelado gelada
#red vermelho vermelha
#blue azul azuis
#green verde verdes
#yellow amarelo amarela
#black preto preta negro negra
#white branco branca
#pink rosa
@club balada dj pista funk baile
+ bom boa melhor doce obrigado bem livre sorte gostoso gostosa delicia
- mau ma triste tristeza mentira mentiras perdi- perdido saudade saudades esquec- culpa erro
* vai bora vem ai ei
x correio- corrida seguro porto rico rica veneno ver vejo viu desejo desejos cama cada nada dia dias hora horas cara boca pele corpo voce coisa nome lembranca manha tudo quem olha! parte cor fala mora demora morena
`,
  phrases: `
heartbreak= part*|quebr*|romp*|destru* meu|o|seu|teu|em|de? meu? coracao ; coracao partido|quebrado|machucado|ferido|aos
love= eu? te amo|adoro|quero ; me? apaixon* por|de voce|ti
leave= eu? vou|vai|foi|fui|vamos embora ; ir embora ; foi-se ; me deixou|deixa|deixe
return= volta|volte|voltar|voltei|vem pra|para|de mim|casa|voce|volta
wake= abr* os|teus|meus olhos
close= fech* os|teus|meus|a olhos|porta
stop= o tempo <stop>|para|parou
hold= nos|em meus|teus|seus? bracos ; segura|segurar|pega|de|da a|na|minha? mao|maos dadas?
lonely= sem voce|ti|teu amor? ; saudade|saudades de? voce|ti ; tao|estou|to so
near= ao|do meu|teu|seu lado ; junto|juntinho|perto de|a voce|ti|mim ; fica comigo
forever= para|pra sempre ; ate o fim ; a|por toda|toda a? vida
night= a|noite|toda noite inteira|toda
rain= cai a|na chuva ; na chuva
crazy= perd* a|o|meu cabeca|controle|juizo
sun= o? sol nasc*|nasce|brilha|raia
echo~= outra|mais|de vez|uma|novo vez?
high= ate|no|ao o? ceu|alto|topo
x= vai|vem cair ; todo|o|no|meu mundo inteiro? ; tempo que|de|pra|todo ; ao mesmo tempo ; meu|ai|por|graca|gracas a? deus ; em baixo ; a mil ; as|mil vezes ; matar|mata a? saudade ; bate|bater papo|palmas ; ta bom
yes= nao|nunca consigo|para|paro|posso|pare? parar|deixar|paro|para|pare|deixo|deixa|deixe? de / ; nao consigo|posso|sei viver|ficar|estar sem / ; nao so|sei|importa / ; sem duvida ; por que nao / ; nao ha|tem nada|ninguem como|igual
no= ja|nao mais ; nao|nunca vai|vou|quero|me|te|se|precisa|tem|ha|tenho|mais|diga|va|deixe|consigo|posso me|te|mais|que|de|embora? ; para|pare de
`,
  no: 'f3 nao nunca jamais sem;f2 nem nenhum nenhuma', cut: 'mas e porque se quando que como onde quem enquanto ate pois', like: 'f como feito igual',
  fn: 'que de a o e do da em um para com nao uma os no se na por mais as dos como mas ao ele das seu sua ou quando muito nos ja eu tambem so pelo pela ate isso ela entre depois sem mesmo aos seus quem nas me esse eles voce essa num nem meu minha te ti foi vou vai vem estou to ta pra pro quero sei tem tudo aqui assim agora ficar tu teu tua',
};
const FR_V = /^(?:e|es|ons|ez|ent|er|ai|as|a|ant|ee|ees|ais|ait|aient|erai|eras|era|erons|eront|erait|i|is|it|ir|irai|issons|issent|issant|ie|ies|its|s|t|re|u|ue|us|ions|iez|ames|erent|eurs?|euses?|le|les|lent|ons-nous|tes?|x)?$/;
export const fr: LangData = {
  norm: flat, nouns: /^[sx]$/, verbs: FR_V,
  words: `
fall tomb- chut- chute chuter
rise lev- leve monter monte montes montent mont-~ soulev-
jump saut-
run cour- cours courir courons courant~
walk~ march- marche
fly vol- envol- envole ailes aile
float flott-
water~ coul-
sink sombr-
spin tourn- tourbillon tournoi-
swing balanc-
shake trembl- secou- frisson- frissons
dance danse danser danses dansez danseur dansait danson- valse tango
hit frapp- cogn-
push pouss-
pull
break bris- cass- briser dechir- fracass-
melt fondre
climb grimp-
slide gliss-
grow grandir grandit
fade disparai- effac- disparu evanoui-
open ouvr- ouvert ouverte ouvre
close ferm- ferme fermer
stop arret- arrete stop
wait attend- attends attente
hold serr- enlac- etreinte
leave adieu partir pars partis quitt- quitte partons
return revien- reviens revenir retour
burn brul- brule bruler flamb-
freeze geler gele
wake reveill- reveille reveil
sleep dorm- dors dort dormir sommeil endorm- endors
hide cach- secret secrets
explode explos- bombe eclat-~
drown noy- noie noyer
bleed saign- sang
fire feu feux flamme flammes incendie
water eau eaux riviere fleuve lac ruisseau
sea mer mers ocean vague! vagues maree
sea~ plage sable ile rivage
rain pluie pluies pleut pleuvoir
rain~ averse
snow neige neiges
snow~ hiver
ice glace~
wind vent vents brise
storm orage orages tempete tonnerre ouragan
lightning eclair eclairs foudre
sun soleil soleils ensoleille
sun~
moon lune lunes
star etoile etoiles
sky ciel cieux
cloud nuage nuages
flower fleur fleurs rose! roses jardin jardins
tree arbre arbres foret feuille! feuilles
mountain montagne montagnes colline
earth terre
earth~ monde
rainbow arc-en-ciel
smoke fumee brouillard brume cendres poussiere
light lumiere lumieres brill- etincelle etincelles lueur
dark obscurite sombre tenebres
dark~ noir!
night nuit nuits minuit
night~ soir soirs soiree
morning matin matins aube aurore
shadow ombre ombres
love amour amours aim- aimer aime amoureux amoureuse amant
love~ coeur coeurs cheri cherie passion tendresse
kiss embrass- baiser baisers bisou bisous
cry pleur- pleure larme larmes sanglots
laugh rire rires rit!
smile sourire sourires souri-
smile~ heureux heureuse bonheur joie
anger colere rage haine
fear peur peurs effroi
lonely solitude
lonely~ seul seule seuls
pain douleur douleurs souffr- blessure blessures peine~ bless-
peace paix calme~
dream reve reves rever revant
crazy fou folle fous folie dingue
drunk ivre ivresse saoul soule
pray priere prieres alleluia prier
hope espoir esper- espoirs
death mort morts mour- meur- mourir tuer
life vivre vivant vivante vis! vivons
life~ vie vies respir- souffle
soul ame ames
beauty belle belles beaute
beauty~ beau joli jolie
loud crier cris crie hurl- bruit
whisper murmur- chuchot-
sing chant- chanson chansons melodie guitare~
sing~ musique
silence silence silences silencieux tais tais-toi
echo echo
beat tambour rythme
bell cloche cloches
time~ temps
clock horloge montre~
money argent fric
gold or! dore doree tresor
gem diamant diamants perle perles bijou bijoux
crown roi reine rois couronne princesse
road route routes chemin chemins rue rues
road~ voyage voyages
car voiture voitures
train train trains
plane avion avions
boat bateau bateaux navire voilier barque
home maison
city ville villes paris~
door porte! portes
key cle cles clef clefs
window fenetre fenetres
eyes oeil yeux
eyes~ regard regards
hand main mains doigts
bird oiseau oiseaux colombe hirondelle
butterfly papillon papillons
gun pistolet fusil
knife couteau epee
phone telephone
letter lettre lettres
party fete fetes
drink boire verre~ vin alcool bois!
game jeu jeux
war guerre guerres bataille soldat
ghost fantome fantomes
god dieu seigneur jesus ange~ anges~
mirror miroir miroirs
big geant immense enorme
small petit petite petits
high haut haute sommet
deep profond profonde profondeur
many mille millions million cent!
half moitie
forever toujours~ eternite eternel eternelle infini
away loin distance lointain
near pres proche
around~ autour
fast vite rapide
slow lentement doucement
hot chaud chaleur chaude
cold froid froide
heavy lourd lourde
#red rouge rouges
#blue bleu bleue bleus
#green vert verte
#yellow jaune
#black noire noirs
#white blanc blanche
@club discotheque dj piste
@temple eglise ave priere
+ bon bonne meilleur doux douce merci libre chance
- mauvais triste tristesse mensonge mensonges perdu perdue perdre oubli- oublie regret regrets mal
x court courte courts souris couleur couleurs tournoi tournee marches mont montant pas ete partie partout monts monte-toi bois sent sens cour cours tour tout tous sou sous jour jours heure heures chose mot mots nom voix bras tete visage peau levres corps fille garcon enfant hier demain tire mais voir regarde regarder pense lit porter
`,
  phrases: `
heartbreak= coeur|coeurs brise|brises|casse|dechire|en miettes? ; <break> le|mon|ton|son coeur
love= tombe|tomber|tombee|tombes|suis <love>|amoureux|amoureuse|love de? toi|lui|elle? ; je t'aime ; je|tu|t te aime ; faire l'amour
leave= je|tu|il|elle|s'en|m'en|t'en|on|vas? m'en|t'en|s'en|en vais|vas|va|allez|aller ; va t'en ; vas|va t|t'en en?
wake= ouvre|ouvrir|ouvrez les|tes|mes yeux
close= ferme|fermer|fermes|fermons les|tes|mes|la yeux|porte ; les yeux fermes
stop= le temps s'arrete|arrete|suspendu ; s'arrete le temps
hold= dans tes|mes|ses|les bras ; prends|prend|tiens|donne ma|la|moi? main ; main dans la main ; prends|serre moi|prends-moi dans
silence= sans un? bruit|mot|parler|rien dire?
lonely= sans toi ; tu me manques ; si|suis|tout|toute|tellement seul|seule
near= pres|a|cote de cote? toi|moi ; a tes|mes|ses cotes|cote ; reste avec|aupres|pres moi|toi|de
forever= pour|a toujours|jamais ; jusqu'a|jusqu'au la|bout|dernier fin|jour? ; toute la|ma vie
night= toute la nuit
echo~= encore et|une encore|fois ; encore encore
crazy= perd* la|ma tete|raison|controle ; devien*|rend* fou|folle|dingue
life= joie de vivre
high= au|dessus|toucher|septieme de|des|le ciel|nuages|sommet
beat= coeur|coeurs qui? bat|battent|battre ; bat mon coeur
rain= sous la pluie
slow= tout doucement ; tout doux
pain= j'ai|fait|fais|faire si|tres|trop? mal ; mal au coeur|ventre
x= me|m'en|t'en|s'en fous|fout|foutre ; tout le monde ; le monde entier ; mal|peine a ; a peine ; de temps en temps ; tout|le temps ; en meme temps ; cent fois ; a cause ; bien sur ; mon dieu ; peu a peu ; petit a petit~ ; au fond de? ; par coeur ; courant d'air
yes= ne|n'|n peux|peut|veux|cesse|arrete|arretes|puis pas|plus? de|m'arreter|arreter|empecher|m'empecher? de / ; peux|peut|sais pas|plus vivre|respirer|dormir|etre sans / ; sans aucun? doute ; rien que ; pas seulement|que ; pourquoi pas ; n'est-ce pas ; n'importe quoi|qui|ou ; je sais pas ; sais|crois pas
no= plus|pas|jamais de|jamais ; arrete|arretez|cesse de
`,
  no: 'e2 pas;f2 sans jamais aucun aucune ni;f3 ne', cut: 'mais et car si quand que qui ou comme parce puisque', like: 'f comme',
  fn: "de la le et les des en un du une que est pour qui dans a par plus pas au sur ne se ce il sont avec ou son lui nous comme mais on si leur y je tu elle mon ton moi toi me te ma ta mes tes suis es ai as j'ai c'est t'es n'est qu'il qu'on tout tous rien quand quoi ça ca sans dit fait faire veux peux vais va aux cette ces j t c d l m qu n s encore deja deux d'un d'une qu'elle",
};
export const it: LangData = {
  norm: flat, nouns: /^$/, verbs: /^(?:o|i|a|iamo|ate|ano|are|ai|asti|arono|ato|ati|ata|ando|avo|avi|ava|avamo|avano|ero|erai|era|eremo|eranno|erei|e|ere|ete|ono|ei|ette|uto|uta|uti|ute|endo|evo|eva|ire|isco|isce|ito|ita|iti|ite|ivo|iva|iro|ira|ii|ar|er|ir|ino)?(?:mi|ti|si|ci|lo|la|li|le|ne|gli)?$/,
  words: `
fall cad- cade cado cadi cadere caduta caduto precipit-
rise salire sale! salgo alz- sorg- sollev-
jump salt-
run corr- corsa
walk~ cammin- passi
fly vol- volo ali!
float galleggi- ondeggi-
sink affond-
spin gir-
swing dondol-
shake trem- scuot-
dance ball- ballo balli danz- danza
hit colp-
break romp- rotto rotta spezz- infranto
melt sciogl-
slide scivol-
fade svan- scompar-
open apr- apro aperto aperta apri
close chiud- chiuso chiusa chiusi
stop ferm- fermati
wait aspett- attesa
hold abbracci- abbraccio string- stringimi
leave addio partire partiro lasci-~
return torn- ritorn- torna
burn bruci- ardere
wake svegli-
sleep dorm- sonno
hide nascond- segreto segreti
explode esplod- bomba
bleed sangue sanguin-
fire fuoco fiamma fiamme
water acqua fiume lago
sea mare onda onde oceano marea
sea~ spiaggia sabbia isola
rain pioggia piov- piogge
snow neve
snow~ inverno
wind vento
storm tempesta temporale tuono
lightning fulmine lampo
sun sole! soleggi-
sun~ estate
moon luna
star stella stelle
sky cielo cieli
cloud nuvola nuvole
flower fiore fiori rosa rose! giardino primavera~
tree albero alberi bosco foglia foglie
mountain montagna montagne collina
earth terra
earth~ mondo
rainbow arcobaleno
smoke fumo nebbia cenere polvere
light luce luci brill- splend-
dark buio oscurita
night notte notti mezzanotte
night~ sera sere
morning alba mattino mattina aurora
shadow ombra ombre
love amore amori amare! amo! ami! ama! amata amato innamor- amor
love~ cuore cuori passione
kiss baci- bacio baci bacia
cry piang- pianto lacrima lacrime
laugh ridere risata risate ridi
smile sorrid- sorriso sorrisi
smile~ felice felicita gioia
anger rabbia odio
fear paura paure
lonely solitudine
lonely~ solo! sola! soli!
pain dolore ferita ferite soffr- male~
peace pace
dream sogn- sogno sogni
crazy pazzo pazza matto follia pazzia
drunk ubriaco ubriaca
pray preg- preghiera
hope speranza sper-
death morte morire muor- muoio morto morta uccid-
life vivere vivo viva~ vivi! vive
life~ vita vite! respir-
soul anima anime
beauty bella~ bello~ bellissima bellezza
loud grid- urla forte~ rumore
whisper sussurr-
sing cant- canzone canzoni canto melodia chitarra~
sing~ musica
silence silenzio zitto zitti
beat tamburo ritmo batte!
bell campana campane
time~ tempo
clock orologio
money soldi denaro
gold oro dorato
gem diamante diamanti perla
crown re! regina corona principessa
road strada strade via~ cammino
road~ viaggio
car macchina auto!
train treno treni
plane aereo aeroplano
boat barca nave navi
home casa
city citta
door porta! porte
key chiave chiavi
window finestra finestre
eyes occhio occhi
eyes~ sguardo sguardi
hand mano mani
bird uccello uccelli rondine gabbiano
butterfly farfalla farfalle
gun pistola fucile
knife coltello lama spada
phone telefono
letter lettera lettere
party festa feste
drink bere bevo vino bicchiere~
game gioco giochi
war guerra guerre battaglia
god dio! signore! gesu angelo~ angeli~
mirror specchio
big gigante immenso immensa enorme
small piccolo piccola
high alto! alta! altezza
deep profondo profonda
many mille milioni
half meta!
forever sempre~ eterno eterna infinito infinita eternita
away lontano lontana lontani lontananza
near vicino vicina accanto
fast veloce
slow piano! lento lentamente
hot caldo calda
cold freddo fredda
#red rosso rossa rossi
#blue blu azzurro
#green verde
#yellow giallo
#black nero nera
#white bianco bianca
+ buono buona bene dolce grazie liberta libero bravo
- brutto triste tristezza bugia bugie perso persa perdo colpa
x volete voleva volevano prego aprile colpevole voluto voluta volere volevo volta volte volto voler stare star america veleno cosa giorno giorni ora ore momento gente mente nome labbra bocca pelle corpo ragazzo ragazza voglia
`,
  phrases: `
heartbreak= cuore spezzato|infranto|rotto|a pezzi? ; <break> il|mi|ti mio|tuo|il? cuore
love= ti amo ; ti voglio bene? ; <love> di te|me|lei|lui
leave= me|te|se ne|ne vado|vai|va|andro ; vado|vai|andare|via via|da
close= chiud* gli|i miei|tuoi? occhi ; occhi chiusi
wake= apr* gli|i miei|tuoi? occhi
hold= tra|fra le tue|mie braccia ; prend*|dammi la|per tua|mia? mano
lonely= senza di? te ; mi manchi
forever= per sempre ; per tutta la vita ; fino alla fine
night= tutta la notte
crazy= perd* la|il testa|controllo
rain= sotto la pioggia
near= vicino a|al me|te|tuo|mio ; accanto a me|te
echo~= ancora una|e volta|ancora
x= per terra ; da solo che ; in tempo ; via da|di ; mio dio ; va bene ; per favore ; tutto il mondo ; e forte
yes= non posso|riesco|puoi vivere|stare|respirare senza / ; non smett*|smetto di|mai? di? / ; non so|solo|importa / ; senza dubbio ; perche non /
no= non mi|ti|si|lo|la|ci|e|ho|voglio|voglia|puoi|posso|c'e mai|piu|di|il|la|le|un|una? ; mai piu ; smett*|smettila di
`,
  no: 'f3 non senza;b2 mai;f2 ne nessun nessuna', cut: 'ma e perche se quando che come dove chi mentre', like: 'f come',
  fn: 'di che la il un non e per in una sono mi ho si lo ma ti cosa le con ci questo ha se io come da qui ti bene tu del al dei della nel alla sei piu me mio mia tua tuo te gli i a o ne quando perche anche hai noi lui lei cosi tutto tutti era essere fare c vuoi voglio poi mai sai chi dove ancora gia',
};
export const de: LangData = {
  nouns: /^(?:e|n|en|er|ern|s|es|chen|lein)$/, verbs: /^(?:e|st|t|en|est|et|te|test|ten|tet|end|ende|enden|n|ne|s)?$/,
  words: `
fall fallen fällt fiel gefallen stürz- gestürzt
rise steig- stieg aufsteh- erheb- aufstehn
jump spring- sprang gesprungen hüpf-
run lauf- läuft lief rennen rennt rannte renn-
walk~ schritte schritt
fly flieg- flog geflogen flügel schweb-~
float treib-~ schwebe schweben
sink sink- versink- sank
spin dreh- gedreht kreis-~ wirbel-
swing schwing- schaukel-
shake zitter- beb- schüttel-
dance tanz- tanz getanzt
hit schlag- schlägt schlug
break bricht brach zerbrech- zerbricht zerbrochen gebrochen kaputt zerreiß-
melt schmelz- schmilz-
climb kletter-
slide gleit- rutsch-
chase jagen jagt
grow wachs- wuchs
fade verschwind- verblass- verschwunden verschwand
open öffn- offen
close schließ- geschlossen
stop stopp- stehenbleib- anhalten halt!~
wait wart- gewartet
hold umarm- festhalten halten~ halte~
leave verlass- verlässt abschied tschüss lebewohl
return zurück zurückkommen wiederkomm-
burn brenn- brannte gebrannt verbrenn-
freeze frier- erfrier- gefroren
wake aufwach- erwach- wach aufgewacht
sleep schlaf- schläfst schläft einschlafen
hide versteck- geheimnis
explode explodier- explosion bombe
drown ertrink- ertrunken
bleed blut- blut blutet
fire feuer flamme flammen
water wasser fluss
sea meer see! ozean welle wellen
sea~ strand insel sand!
rain regen regn- regnet
snow schnee schnei-
snow~ winter
ice eis
wind wind winde
storm sturm stürme donner gewitter orkan
lightning blitz blitze
sun sonne sonnen sonnenschein sonnenlicht
sun~ sommer
moon mond mondlicht mondschein
star stern sterne sternen
sky himmel
cloud wolke wolken
flower blume blumen rosen blüh- blüte garten~
tree baum bäume wald wälder blätter
mountain berg berge
earth erde
earth~ welt
rainbow regenbogen
smoke rauch nebel asche staub
light licht lichter leucht- scheint strahl- funkel- glänz-
dark dunkel dunkelheit finster
night nacht nächte mitternacht
night~ abend
morning morgens sonnenaufgang morgenrot
shadow schatten
love liebe lieben liebst liebt geliebt verlieb- verliebt liebling
love~ herz herzen
kiss küss- kuss küsse
heartbreak herzschmerz liebeskummer
cry weine weinen weinst weint geweint träne tränen
laugh lach- gelacht
smile lächel- lächeln
smile~ glücklich glück freude
anger wut zorn hass hass-
fear angst ängste furcht fürcht-
lonely einsam einsamkeit allein alleine
pain schmerz schmerzen wunde wunden leid~
peace frieden ruhe~
dream traum träume träum- geträumt
crazy verrückt wahnsinn irre!
drunk betrunken besoffen
pray beten gebet amen
hope hoff- hoffnung
death tod! tot sterb- stirbt starb töt-
life lebendig leben~ lebe~
life~ atem atm- atemlos
soul seele seelen
beauty schön~ schöne~ wunderschön schönheit
loud laut! laute! schrei- schreien
whisper flüster- leise
sing singen sang! lied lieder melodie
sing~ musik
silence stille schweig- still!
echo echo
beat herzschlag trommel takt~
bell glocke glocken
time~ zeit
clock uhr stunden~
money geld
gold gold golden goldene
gem diamant diamanten
crown könig königin krone prinzessin
road straße straßen strasse wege
road~ reise
car auto autos wagen!
train zug! züge
plane flugzeug
boat boot schiff schiffe
home zuhause heimat heim!
home~ haus
city stadt städte berlin
door tür türen tor!
key schlüssel
window fenster
eyes auge augen
hand hand hände händen
bird vogel vögel adler
butterfly schmetterling schmetterlinge
gun waffe pistole
knife messer schwert
phone telefon handy
letter brief briefe
party party feier- feiern fest!~
drink trink- wein! bier schnaps glas~
game spiel- spiel
war krieg kampf kämpf- soldat soldaten kriegsminister
ghost geist~ geister
god gott engel~
mirror spiegel
big riesig riesen
small klein kleine kleiner winzig
high hoch höher höhe
deep tief tiefer
many tausend tausende millionen
half halb halbe hälfte
forever ewig ewigkeit unendlich immer~ unendlichkeit
away fern ferne weg! weit~
near nah nähe näher
around~ herum
fast schnell schneller
slow langsam
hot heiß heiße hitze
cold kalt kalte kälte
heavy schwer~
#red rot rote roter
#blue blau blaue blauer
#green grün grüne
#black schwarz schwarze
#white
@space weltall kapitän raumschiff
@club club dj bass
@battle krieger feind sieg
+ gut gute besser süß danke frei freiheit
- schlecht traurig trauer lüge lügen verloren verlier- schuld
x liefern leider gebeten kriegen kriege mal male weil weile heute morgen mich dich leid mund haut tag tage stunde wort worte name kind kinder mann frau mädchen junge schau seh sehen sieht
`,
  phrases: `
heartbreak= herz|herzen gebrochen|bricht|zerbricht|brechen|zerbrochen|kaputt ; gebrochenes|gebrochene herz|herzen ; brichst|brich|brach mir|mein das|mein? herz
love= ich? liebe dich ; hab|habe dich lieb ; hals über kopf
leave= geh* weg|fort ; lass* mich|dich|los|ihn|es? los|gehn|gehen ; auf wiedersehen
close= schließ*|mach* die|deine|meine augen|tür zu? ; augen zu
wake= mach* die|deine augen auf ; wach auf
stop= zeit bleibt|steht still|stehen ; bleibt|steht|blieb die? zeit|welt|uhr still|stehen ; hör* auf ; bleib* stehen|stehn
hold= halt|halte|hält|halten|hältst mich|dich|uns fest? ; in|deine|meinen|deinen|meine armen|arme|arm ; hand in hand ; gib|nimm mir|meine deine|hand hand?
near= bei|neben|an mir|dir|meiner|deiner seite? ; bleib* bei mir|dir
lonely= ohne dich|mich ; du fehlst mir? ; ganz? allein|alleine
forever= für immer ; für alle zeit|zeiten|ewigkeit ; bis ans|zum ende|schluss|tod ; immer und|wieder ewig~|wieder
echo~= immer|wieder|noch wieder|und|einmal wieder?
night= die ganze nacht ; durch die nacht ; heute nacht
crazy= den|meinen|deinen verstand|kopf verl*
pain= tut|tat|tuts so? weh
x= in|im|zum|am fall ; auf|jeden|keinen fall ; ein|zwei|jedes|dieses|nächste|letztes mal ; gott sei dank ; oh|mein gott ; auf dem weg ; ein bisschen ; die ganze|alle welt|zeit ; zur|von|eine|lange|kurze|keine|viel|alle zeit ; das leben
yes= ohne|kein zweifel ; nicht nur|mehr ohne|als|genug / ; nicht aufhör*|aufhören / ; kann|will nicht ohne ; weiß nicht ; warum nicht ; keine ahnung
no= nicht mehr ; nie wieder|mehr ; kein|keine mehr|einzige
`,
  no: 'e2 nicht;f2 kein keine keinen keiner ohne nie niemals weder', cut: 'aber und weil wenn dass denn wo was wer wie als bis oder', like: 'f wie',
  fn: 'der die und in den von zu das mit sich des auf für ist im dem nicht ein eine als auch es an werden aus er hat dass sie nach wird bei einer um am sind noch wie einem über einen so zum war haben nur oder aber vor zur bis mehr durch man sein wurde ich du wir ihr mich dich mir dir uns mein dein meine deine doch dann wenn bin bist hab kann will wo was hier da jetzt schon kein alles nichts',
};
const TR_V = /^(?:(?:[ıiuü]?[lnş]|[dt][ıiuü]r|[ıiuüa]t)?(?:m[ae]|m(?=[ıiuü]yo))?(?:y?[ıiuü]yo(?:r|$)|[ıiuüae]?r|[ıiuüae]?z|[dt][ıiuü]|m[ıiuü]ş|y?[ae]c[ae][kğ]|s[ae]|y?[ae]n?|m[ae][kğ]|y?[ıiuü]p|y?[ae]r[ae]k|[dt][ıiuü][kğ]|s[ıiuü]n|y?[ıiuü]n|y?[ıiuü]ş)?(?:l[ae]r|[ıiuü]?[kmnz]|s[ıiuü]n(?:[ıiuü]z)?|y?[ıiuü]m|y?[ıiuü]z|l[ıi]m|ken|c[ae]|s[ae]m?|d[ıiuü]|[ıiuü])*)$/;
export const tr: LangData = {
  nouns: 'tr', verbs: TR_V, not: /m(?:[ae](?:m|z|s[ıi]n|y[ıi]n|dan|den|d[ıi].*|yı.*|yi.*|zs[ıi]n|m[ıi]ş.*|yac.*|yec.*)?|[ıiuü]yo.*)$/,
  words: `
fall düş- düşüyorum devril-
rise yüksel- kalk-
jump zıpla- atla-
run koş-
walk~ yürü- adım
fly uç- kanat kanatlar uçar
sink
spin dön-~ dönüyor
swing salla- sallan-
shake titre- sars-
dance oyna-~ dans dansöz
hit vur-
break kır- kırık kopar- parçala-
melt eri- eriyor
fade kaybol- sil-~ sön-
open aç- açık
close kapat- kapalı kapan-
stop dur- durdur-
wait bekle- bekler bekliyor
hold sarıl- sarıl kucak
leave ayrıl- veda elveda ayrılık terket- gidiyorum
return geri dönsen
burn yan- yanıyor yak-
wake uyan- uyanık
sleep uyku uyu- uykusuz ninni
hide sakla- saklan- gizli sır
drown boğul-
bleed kan! kana-
fire ateş alev alevler yangın
water su! nehir ırmak
sea deniz dalga dalgalar okyanus denizler
rain yağmur yağmurlar yağ-
snow kar!
snow~ kış
wind rüzgar rüzgâr
storm fırtına
lightning şimşek yıldırım
sun güneş
moon ay! mehtap dolunay
star yıldız yıldızlar
sky gökyüzü gök!
cloud bulut bulutlar
flower çiçek çiçekler gül güller lale bahar~ bahçe~
tree ağaç orman yaprak yapraklar
mountain dağ dağlar
earth~ dünya toprak
smoke duman sis!
light ışık ışıklar parla- mum!
dark karanlık
night gece geceler geceleri
night~ akşam
morning sabah şafak
shadow gölge gölgeler
love aşk aşkım aşkı sev- sevgi sevgili sevgilim aşık sevda
love~ kalp kalbim kalbi kalbimi yürek yüreğim gönül gönlüm canım
kiss öp- öpücük
cry ağla- gözyaşı gözyaşları gözyaşım
laugh güldü gülüyor gülmek kahkaha
smile gülümse- gülüş
smile~ mutlu mutluluk
anger öfke nefret
fear kork- korku
lonely yalnız yalnızlık yalnızım
pain acı! acılar yara! yaralar yaralı dert dertler acıt-
peace huzur barış
dream rüya rüyalar hayal hayaller rüyam
crazy deli delir- çılgın divane
drunk sarhoş
pray dua dualar
hope umut umutlar
death ölüm öl- ölürüm
life~ hayat yaşa- nefes ömür ömrüm
soul ruh ruhum
beauty güzel~ güzelim
loud bağır- çığlık haykır-
whisper fısılda-
sing şarkı şarkılar türkü şarkım
silence sessiz sessizlik sus- sessizce
time~ zaman
clock saat~
money para!
gold altın!
gem elmas inci!
crown kral kraliçe taç
plane uçak uçağı
road yol! yollar yolun yolum sokak sokaklar
car araba
train tren
boat gemi vapur
home ev! evim
city şehir şehirler istanbul
door kapı kapılar kapım
window pencere cam!
eyes göz gözler gözlerin gözlerim gözlerini gözlerinde
hand el! eller ellerin ellerim elini
bird kuş kuşlar
butterfly kelebek kelebekler
gun silah kurşun
knife bıçak hançer
phone telefon
letter mektup
party parti eğlen-
drink rakı şarap kadeh
war savaş
god allah tanrı rabbim allahım
mirror ayna
small küçük minik
high yüksek
deep derin
many bin! binlerce milyon
half yarım yarı!
forever sonsuz sonsuza ebedi daima~
away uzak uzaklar uzakta uzaklara
near yakın yanımda yanıma
fast hızlı
slow yavaş yavaşça
hot sıcak
cold soğuk
#red kırmızı
#blue mavi
#green yeşil
#black siyah kara~
#white beyaz
#pink pembe
@heart yar yâr bebeğim
+ iyi tatlı şeker
- kötü yalan yalanlar kayıp zor suç
x düşün- düşman- düşük düşünce kanal kanalı kırk yani yanlış- yakıt- kalkın- eriş- açlık uyum- dönem- durum durumu yakala- yan! yana yanı yanında gel gelsin gelir git bir güle gün gönder gör görür açı sana dudak saç yer
`,
  phrases: `
heartbreak= kalp|kalbim|kalbimi|kalbi|yüreğim|yüreğimi|gönlüm|gönlümü <break>|kır*|kırıl*
love= aşık|aşığım|aşıkım ol*|sana ; seni seviyorum
leave= çek* git*|gidiyorum ; bırak* git* ; terk et*|edip|eden
return= geri dön*|gel*
close= gözlerimi|gözlerini|gözleri kapa*
wake= gözlerimi|gözlerini aç*
stop= zaman dur*
lonely= sensiz ; sen yok*|yoksan
hold= sarıl bana ; elimi|elini|ellerimi tut*
forever= sonsuza dek|kadar ; ömür boyu
echo~= tekrar tekrar ; bir daha ; yine yine
night= bütün|her gece
crazy= deli gibi|oldum|divane
x= dön baba ; iyi geceler ; göz göre
no= bir daha|artık _? *me|*ma
`,
  no: 'b1 değil yok yoktur;f2 asla hiç', cut: 'ama ve çünkü eğer ki', like: 'b gibi',
  fn: 'bir ve bu da de için ne ben sen o biz siz ile çok gibi daha var yok ama beni seni sana bana benim senin onu mi mı mu mü ki her şey kadar sonra diye olan oldu olsun hiç artık şimdi bile en ya nasıl neden değil olur oy hadi haydi',
};
export const id: LangData = {
  nouns: 'id', verbs: /^(?:kan|i|an|nya|ku|mu|lah|kah)*$/,
  words: `
fall jatuh terjatuh menjatuhkan gugur berguguran runtuh
rise bangkit naik terbit
jump lompat melompat loncat
run lari berlari berlarian
walk~ melangkah langkah langkahku berjalan
fly terbang melayang sayap
float mengapung hanyut
sink tenggelam
spin berputar memutar putar
swing berayun ayun bergoyang~
shake bergetar gemetar guncang getar
dance menari joget berdansa goyang tari dansa
hit pukul memukul
push dorong mendorong
pull tarik menarik~
break pecah patah hancur retak menghancurkan
melt meleleh luluh
climb mendaki memanjat
grow tumbuh bertumbuh
fade hilang menghilang pudar memudar lenyap sirna
open buka membuka terbuka
close tutup menutup tertutup
stop berhenti terhenti henti
wait tunggu menunggu menanti penantian menantimu
hold peluk memeluk pelukan genggam menggenggam pelukanmu dekap dekapan
leave pergi tinggalkan meninggalkan berpisah perpisahan
return kembali pulang
burn bakar membakar terbakar
freeze membeku beku
wake bangun terbangun terjaga
sleep tidur tertidur terlelap lelap
hide sembunyi bersembunyi rahasia
explode meledak ledakan
bleed darah berdarah
fire api bara!
water air! sungai mengalir~
sea laut lautan samudra samudera ombak gelombang pantai~
rain hujan rintik gerimis
snow salju
wind angin
storm badai petir~ guntur
lightning kilat
sun matahari mentari surya
moon bulan~ rembulan purnama
star bintang bintang-bintang
sky langit angkasa
cloud awan
flower bunga mawar melati mekar
tree pohon hutan daun
mountain gunung
earth bumi
earth~ dunia
rainbow pelangi
smoke asap kabut debu
light cahaya terang bersinar sinar lampu
dark gelap kegelapan
night malam semalam~
night~ senja
morning pagi fajar
shadow bayang bayangan bayangmu bayang-bayang
love cinta mencintai mencintaimu cintaku cintamu kekasih kasih~
love~ hati hatiku hatimu sayang~ asmara
kiss cium mencium ciuman kecup
cry tangis menangis menangisi tangisan
laugh tertawa tawa
smile senyum tersenyum senyuman senyummu
smile~ bahagia gembira
anger marah amarah benci membenci
fear takut ketakutan
lonely sendiri~ sepi kesepian sunyi sendirian
pain sakit luka terluka perih derita pedih nyeri
peace damai tenang~
dream mimpi bermimpi mimpiku
crazy gila tergila-gila
drunk mabuk
pray doa berdoa doaku
hope harap berharap harapan
death mati kematian
life hidup~
life~ napas nafas bernapas
soul jiwa jiwaku
beauty cantik indah keindahan
loud teriak berteriak
whisper bisik berbisik bisikan
sing nyanyi bernyanyi lagu nyanyian
silence diam~ terdiam hening
call~ memanggil panggil
beat detak detakan degup
time~ waktu
clock~ detik
money uang duit
gold emas
crown raja ratu
road jalan~ jalanan
home rumah
city kota
door pintu
window jendela
eyes mata matamu mataku
hand tangan tanganmu jemari
bird burung
butterfly kupu-kupu
letter surat
game permainan
war perang
god tuhan allah
mirror cermin
many ribuan ribu jutaan juta seribu
half separuh setengah
forever selamanya abadi selalu~ selama-lamanya
away jauh
near dekat sisiku sisimu
fast cepat
slow~ perlahan pelan
hot panas
cold dingin
#red merah
#blue biru
#black hitam
#white putih
#green hijau
#yellow kuning
+ baik manis senang rindu~
- bohong salah kecewa sedih
x bayangkan hari dan kata nama wajah bibir
`,
  phrases: `
heartbreak= patah hati ; hati|hatiku|hatimu yang? patah|hancur|terluka|retak
love= jatuh cinta|hati
close= pejam*|tutup mata*
wake= buka mata*
cry= air mata*
leave= pergi dari|meninggalkan|jauh
hold= pegang|genggam tangan*
lonely= tanpa dirimu|kamu|mu ; tanpamu
near= di sisi*|sisiku|sampingku|sampingmu|dekatmu ; di samping*
time= waktu berlalu
night= malam ini
echo~= lagi dan lagi ; sekali lagi
sun= matahari terbit
x= air muka ; hati-hati di? ; hati hati ; jalan keluar ; makan hati ; dari hati
yes= tak|tidak hanya|cuma|tahu|peduli / ; bukan hanya|cuma
no= tak|tidak|takkan|jangan pernah|akan|lagi|bisa|mau|ingin|perlu|ada
`,
  no: 'f3 tak tidak jangan tanpa takkan nggak gak enggak bukan ga', cut: 'tapi dan karena jika bila saat yang namun', like: 'f bagai seperti bagaikan laksana',
  fn: 'yang dan di itu dengan untuk tidak ini dari dalam akan pada juga saya ke karena bisa ada mereka lebih sudah atau saat oleh aku kamu kau ku mu dia kita kami apa siapa tak bila jika telah pernah lagi hanya masih saja semua sang tapi namun engkau dirimu diriku padamu padaku denganmu bersama walau meski',
};
export const ru: LangData = {
  nouns: 'ru', verbs: /^(?:ю|у|ешь|ет|ем|ете|ют|ут|ишь|ит|им|ите|ят|ат|л|ла|ло|ли|ть|й|йте|и|я|в|ал|ала|али|ать|ил|ила|или|ить|ел|ела|ели|еть|ай|айте|нь|ь|ем|ающий|ая|н|на|ны|нный|нная|ется|емся|)(?:ся|сь)?$/,
  words: `
fall пада- падать упа- упад- падение
rise встава- встан- встать поднима- подним- подня-
jump прыга- прыгн-
run бег- бежать бежит бегу беж- побеж- убега-
walk~ шаг шаги шага- иду! брод-
fly лета- лететь летит лечу летят улета- улет- полёт крылья крыло
float плыв- плыть плывёт
sink тон- тону утон-
spin круж- кружит кружится вертит- верт-
swing кача- качели качается
shake дрож- тряс-
dance танц- танцу- танцева- танец пляс- танцы
hit бить бьёт бей! удар удары ударя-
break лома- разбива- разби- сломал- слома- разбить разбитый разбитое
melt тает таять растая-
hide прята- спрят- скрыва- тайна тайны
fade исчеза- исчезн- угаса- гасн-
open откры- открыва- открой
close закрыва- закрой закры-
stop останови- останов- стой! остановись стоп
wait жду ждать ждёт ждёшь ждал- жди подожд- ожидан-
hold обнима- обними обня- держи! держать объятия объятиях
leave уход- уйти ушёл ушла уйду прощай прощайте уезжа- прощание
return верн- вернись возвраща- назад вернуться
burn гореть горит горят сгора- пыла- горю
freeze замерза- замёрз замёрзла
wake просыпа- просн- проснись
sleep спать спит спят спи сплю усну- засыпа- сон! колыбельная
explode взрыв взрыва- бомба
bleed кровь крови кровью
fire огонь огня огнём пламя костёр огни~
water вода воды водой река реки реке ручей
sea море моря морем океан волна волны волнами берег~
rain дождь дождя дожди дождём ливень
snow снег снега снегом снежинки метель вьюга
snow~ зима зимой зимы
ice лёд лед льда льдом мороз
wind ветер ветра ветром ветры
storm буря гроза гром шторм бури
lightning молния молнии
sun солнце солнца солнцем рассвет
sun~ лето летом лета
moon луна луны луной месяц~ луною
star звезда звёзды звезды звёзд звездой
sky небо неба небеса небес небе
cloud облако облака туча тучи облаком
flower цветок цветы цветов роза розы сирень расцвета-
tree дерево деревья лес леса листья листва берёза яблони
mountain гора горы горах
earth земля земли землёй землю
earth~ мир! мира!
smoke дым дыма дымом туман туманы пыль пепел
light свет света светом свети- сия- фонари фонарь свеча блест-
dark темнота тьма темно тёмный темноте
night ночь ночи ночью ночей ночами полночь
night~ вечер вечером
morning утро утром утра заря
shadow тень тени
love любовь любви любовью любим- любл- люби- любила любил люблю любить влюб- любимый любимая
love~ сердце сердца сердцем сердечко
kiss целу- поцелуй поцелуи поцелу-
cry плака- плачь плачет плачу плач- слеза слёзы слезы слёз слезами рыда-
laugh смех смеяться смеётся смеюсь смея-
smile улыб- улыбка улыбка улыбку
smile~ счастье счастлив радость счастья
anger злость гнев ненави- ярость
fear страх страхи бояться боюсь страшно
lonely одиноч- одинок- одиночество одинокий
pain боль больно боли болью рана раны
peace покой
dream мечта мечты мечта- сны снов снится снах мечтой
crazy безум- сумасшедш- безумие
drunk пьян- пьяный пьяная
pray молитва молюсь молиться молитвы
hope надежда надежды надеюсь
death смерть смерти умира- умер умру умереть убит- убива- мёртв- могила
life живой живу жить живёт живая
life~ жизнь жизни дыша- дыхание
soul душа души душой душе
beauty красив- красота прекрасн- красивая
loud крич- кричать крик громк- громко
whisper шепч- шёпот шепта- шёпотом
sing петь пою поёт песня песни песню пел пела мелодия
silence тишина тишины тишине молча- молча молчит молчание тихо~
echo эхо
beat стучит сердцебиение барабан ритм
bell колокол колокола звон
call~ зов позови позов- зову
time~ время времени
clock часы минуты~
money деньги денег рубль
gold золото золотой золотая золотые
crown король королева корона царь
road дорога дороги путь пути дорог улица улицы
car машина машины авто
train поезд поезда вокзал
plane самолёт самолет
boat корабль корабли лодка
home дом дома! домой
city город города городе москва
door дверь двери
key ключ ключи
window окно окна окном окне
eyes глаза глаз глазами глазах
eyes~ взгляд
hand рука руки руку руках рукой ладони
bird птица птицы птицей кукушка
butterfly бабочка бабочки
gun пуля пули ружьё выстрел
knife нож ножи меч
phone телефон
letter письмо письма
party праздник вечеринка
drink вино пить пьём водка бокал~
game игра играть~
war война войны бой! боя солдат солдаты битва
god бог бога боже господь ангел~
mirror зеркало зеркала
big огромн-
small маленьк-
high высоко высота выше
deep глубок- глубина
many тысяч- тысячи миллион миллионы сотни
half половина пол!
forever навсегда вечно вечность всегда~ вечный навеки
up~ вверх
down~ вниз
away далеко прочь вдали вдаль
near рядом близко
around~ вокруг
fast быстро быстрее скорость
slow медленно
hot жар жарко горяч-
cold холод холодно холодный холодная
#red красный красная красное алый
#blue синий синее синяя голубой голубая
#green зелёный зеленый
#white белый белая белые белым
#black чёрный черный чёрная
@battle враг победа герой удачи
+ хорошо добрый лучший нежн- сладк- свобода удача
- плохо грустно грусть печаль тоска ложь обман прост- жаль беда
x цвет цвета цветом дорого дорогой дорогие дорогая прочие прочих тонн тони снова пока стен стена день дни дня сегодня завтра слово слова имя лицо губы друг друзья мама папа девочка мальчик живо поле полный
`,
  phrases: `
heartbreak= разби*|слом*|рв* моё|мое|твоё|мне|тебе|моё? сердце|сердца ; сердце разбито|болит|ранено
love= я? тебя люблю|любила|любил ; я? люблю тебя
leave= уход*|уйд* от|навсегда? меня|тебя
return= вернись ко|домой мне? ; верн* назад|домой|обратно
close= закр* глаза|дверь ; глаза закр*
wake= откр* глаза
stop= время остан*|замер*
hold= за руку|руки ; держ* меня|за крепче|руку? ; в моих|твоих|его|её объятиях|руках
lonely= без тебя|меня ; я|совсем|остался|осталась один|одна
near= со мной ; рядом со|с мной|тобой
night= всю ночь ; каждую ночь
crazy= схо* с ума ; свести|сводишь с ума
echo~= снова и снова ; опять и опять ; ещё|еще раз
x= один раз ; за то ; на свете~ ; пол дня ; в|во время
yes= не только|просто|знаю|могу|мог|понимаю без|как|что|жить|дышать? / ; без сомнений
no= больше не|нет ; никогда не ; не надо|нужно|хочу|могу|буду|будет|стоит
`,
  no: 'f1 не;f2 без нет нельзя', cut: 'но и а что если когда где как кто', like: 'f как словно будто',
  fn: 'и в не на я что ты он с как а то это по но они мы все она так его из за у же вы от бы мне меня тебя тебе мой моя твой твоя мной тобой для только ещё еще если нас вас их ли или когда где кто да нет был была были быть есть будет уже там тут здесь этот эта себя до о',
};
