'use strict';

const { ulid } = require('ulid');

const tableName = 'store_settings';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.createTable(tableName, {
        id: {
          type: Sequelize.STRING,
          primaryKey: true,
          allowNull: false,
        },
        store_id: {
          type: Sequelize.STRING,
          allowNull: false,
          references: {
            model: 'stores',
            key: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        require_closing_stock_count: {
          type: Sequelize.BOOLEAN,
          defaultValue: true,
        },
        require_opening_cash: {
          type: Sequelize.BOOLEAN,
          defaultValue: true,
        },
        wa_selforder_enabled: {
          type: Sequelize.BOOLEAN,
          defaultValue: false,
        },
        allow_negative_stock: {
          type: Sequelize.BOOLEAN,
          defaultValue: false
        },
        low_stock_threshold: {
          type: Sequelize.INTEGER,
          defaultValue: 0,
        },
        created_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.NOW,
        },
        updated_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.NOW,
        },
      }, { transaction })

      const [storeWithoutSettings] = await queryInterface.sequelize.query((
        `
      SELECT s.id as store_id
      from stores s
      left join store_settings ss on ss.store_id = s.id
      where ss.id is null
      `
      ), { transaction })

      if (storeWithoutSettings.length === 0) return;

      const now = new Date();

      const records = storeWithoutSettings.map(row => ({
        id: ulid(),
        store_id: row.store_id,
        created_at: now,
        updated_at: now,
      }))

      await queryInterface.bulkInsert(tableName, records, { transaction })
    })
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(`
        DELETE from store_settings
        WHERE store_id in (select id from stores)
      `, { transaction })
      await queryInterface.dropTable(tableName, { transaction });
    })
  }
};
