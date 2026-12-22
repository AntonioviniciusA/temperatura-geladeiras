import { sqliteTable, text, real, integer } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';

export const geladeiras = sqliteTable('geladeiras', {
  id: text('id').primaryKey(),
  codigo: text('codigo').notNull(),
  descricao: text('descricao').notNull(),
  local: text('local').notNull(),
  criadoEm: text('criadoEm').notNull(),
  primeiraMedicaoEm: text('primeiraMedicaoEm'),
  ordem: integer('ordem').notNull().default(0),
  estado: text('estado', { enum: ['ligada', 'desligada', 'arquivada'] }).notNull().default('ligada'),
  limiteMin: real('limiteMin'),
  limiteMax: real('limiteMax'),
  estadoDesde: text('estadoDesde'),
});

export const registrosTemperatura = sqliteTable('registros_temperatura', {
  id: text('id').primaryKey(),
  geladeiraId: text('geladeiraId').notNull().references(() => geladeiras.id),
  temperatura: real('temperatura').notNull(),
  origem: text('origem', { enum: ['medicao', 'estimativa'] }).notNull().default('medicao'),
  dataHora: text('dataHora').notNull(),
});

export const logs = sqliteTable('logs', {
  id: text('id').primaryKey(),
  acao: text('acao').notNull(),
  detalhes: text('detalhes').notNull(),
  dataHora: text('dataHora').notNull(),
});

export const geladeirasRelations = relations(geladeiras, ({ many }) => ({
  registros: many(registrosTemperatura),
}));

export const registrosRelations = relations(registrosTemperatura, ({ one }) => ({
  geladeira: one(geladeiras, {
    fields: [registrosTemperatura.geladeiraId],
    references: [geladeiras.id],
  }),
}));

export const configuracoesSistema = sqliteTable('configuracoes_sistema', {
  id: integer('id').primaryKey(),
  senhaAcessoHash: text('senhaAcessoHash').notNull(),
  senhaMestreHash: text('senhaMestreHash'),
  versaoSessao: integer('versaoSessao').notNull().default(1),
  historicoDias: integer('historicoDias'),
  historicoInicio: text('historicoInicio'),
  logsDias: integer('logsDias').default(30),
  ultimaLimpeza: text('ultimaLimpeza'),
});
export const sessoesSistema = sqliteTable('sessoes_sistema', {
  tokenHash: text('tokenHash').primaryKey(),
  versao: integer('versao').notNull(),
  expiraEm: text('expiraEm').notNull(),
});
export const tentativasSistema = sqliteTable('tentativas_sistema', {
  escopo: text('escopo').primaryKey(),
  quantidade: integer('quantidade').notNull(),
  inicio: integer('inicio').notNull(),
});

export const migracoesSistema = sqliteTable('migracoes_sistema', { id: text('id').primaryKey() });
