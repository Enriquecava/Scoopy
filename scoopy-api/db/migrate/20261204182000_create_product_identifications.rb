class CreateProductIdentifications < ActiveRecord::Migration[8.1]
  def change
    create_table :product_identifications do |t|
      t.references :user, null: false, foreign_key: true
      t.references :provider, null: false, foreign_key: true
      t.text :url, null: false
      t.string :status, null: false, default: "pending"
      t.string :identifier
      t.string :identification_error
      t.datetime :started_at
      t.datetime :finished_at

      t.timestamps
    end

    add_index :product_identifications, [ :user_id, :created_at ]
    add_index :product_identifications,
              :user_id,
              unique: true,
              where: "status IN ('pending', 'processing')",
              name: "index_product_identifications_on_active_user"
    add_check_constraint :product_identifications,
                         "status IN ('pending', 'processing', 'completed', 'failed')",
                         name: "product_identifications_status_check"
  end
end
