
process.env.ELECTRON_BUILD = 'true';

try {
    const { build } = await import('vite');

    await build();

    console.log('');
    console.log('Build do PontoFácil para Windows concluído.');
    console.log('Arquivos disponíveis na pasta dist.');

} catch (error) {
    console.error('Erro ao compilar a versão Windows:', error);
    process.exitCode = 1;
}
