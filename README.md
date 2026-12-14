# temperatura-geladeiras
site para armazenar temperatura de geladeiras comerciais 

### Configurações administrativas

O botão de engrenagem do painel permite cadastrar a senha mestre uma vez, alterá-la
somente informando a anterior, e alterar a senha de acesso com a senha atual.
Ambas são armazenadas como hashes scrypt com salt individual; trocar a senha de
acesso invalida todas as sessões. As credenciais antigas de ambiente são usadas
apenas na inicialização do banco de configurações; depois, a interface é a fonte
de autoridade. Não existe redefinição por e-mail operante.

Histórico e logs têm períodos independentes em dias, ou ilimitado. Inicialmente,
o histórico permanece ilimitado e os logs mantêm o prazo anterior de 30 dias.
Alterações exigem a senha mestre e confirmação explícita de exclusão definitiva.
A limpeza é realizada na próxima consulta do sistema, no máximo uma vez por hora
em condições normais, e volta a ser elegível quando os prazos são alterados.
Exporte o histórico antes de reduzir a retenção. Os registros vencidos não
podem ser recriados pela funcionalidade de preenchimento de faltantes.
